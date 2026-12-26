// Server-backed activity: wallet-linked accounts see Quick Pay, Protected Booking and Bridge & Convert
// history across devices. Index lists are bounded; returned rows never include the account uid.
import type {
  ActivityBooking,
  ActivityItem,
  ActivityPayment,
  ActivityResponse,
  ActivitySyncRequest,
  ActivitySyncResponse,
  BookingStatus,
  Hex,
  LinkedWallet,
  Quote,
} from "@ethcm/api";
import { getAddress, isAddress, keccak256, stringToBytes, zeroHash } from "viem";

import type { ChainClient } from "@/lib/chain";
import { formatDecimal } from "@/lib/money";
import { loadBooking } from "@/lib/booking";
import { ApiException } from "@/lib/errors";
import { bytes32 } from "@/lib/http";
import { orderKey, type StoredOrder } from "@/lib/quote";
import { historyOrderStatus, type HistoryOrderStatus } from "@/lib/settle";
import type { Store } from "@/lib/store";
import { listBridgeHistory, type BridgeHistoryItem } from "@/lib/bridge-payout";
import { listLinkedWallets } from "@/lib/wallet-link";

const INDEX_MAX = 200;
const BRIDGE_MAX = 50;
const CANDIDATE_MAX = INDEX_MAX * 12;
const EXPORT_MAX = 500;

const orderSnapshotKey = (id: string) => `activity:order:${id.toLowerCase()}`;
const bookingSnapshotKey = (id: string) => `activity:booking:${id.toLowerCase()}`;
const uidOrdersKey = (uid: string) => `activity:uid:${uid}:orders`;
const uidBookingsKey = (uid: string) => `activity:uid:${uid}:bookings`;
const addrOrdersKey = (address: string) => `activity:addr:${address.toLowerCase()}:orders`;
const addrBookingsKey = (address: string) => `activity:addr:${address.toLowerCase()}:bookings`;

type IndexEntry = { id: string; at: number };
type OrderLike = {
  quote: Pick<Quote, "orderId" | "payer" | "thbSatang" | "tokenAmount" | "expiry">;
  rate: { thbPerUsdc: string };
  maskedId: string;
};
type StoredOrderSnapshot = {
  orderId: Hex;
  payer: Hex;
  thbSatang: string;
  tokenAmount: string;
  thbPerUsdc: string;
  maskedId: string;
  expiry: string;
  /** Milliseconds. */
  createdAt: number;
  /** Never returned; used only to prove ownership while syncing old records. */
  ownerUid?: string;
};
type StoredBookingSnapshot = ActivityBooking & { ownerUid?: string };
type PaymentSource = { kind: "payment"; id: string; at: number; key: string };
type BookingSource = { kind: "booking"; id: string; at: number; key: string };
type BridgeSource = { kind: "bridge"; id: string; at: number; key: string; item: BridgeHistoryItem };
type Source = PaymentSource | BookingSource | BridgeSource;

export type ActivityDeps = {
  store: Store;
  bookingStore: Store;
  accountStore: Store;
  chain: ChainClient;
  /** Unix seconds. */
  now: () => number;
};

function cleanId(raw: string): string | null {
  const parsed = bytes32.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

function cleanTime(value: unknown, nowMs: number): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= nowMs) {
    return Math.trunc(value);
  }
  return nowMs;
}

async function addToIndex(store: Store, key: string, entry: IndexEntry): Promise<void> {
  const listed = await store.lrange<IndexEntry>(key, 0, INDEX_MAX - 1);
  const seen = new Set<string>();
  for (const item of listed) {
    if (item && typeof item.id === "string") seen.add(item.id.toLowerCase());
  }
  if (seen.has(entry.id.toLowerCase())) return;
  await store.lpush(key, entry);
  await store.ltrim(key, 0, INDEX_MAX - 1);
}

function orderSnapshotOf(id: Hex, order: OrderLike, createdAt: number, ownerUid?: string): StoredOrderSnapshot {
  return {
    orderId: id,
    payer: order.quote.payer,
    thbSatang: order.quote.thbSatang,
    tokenAmount: order.quote.tokenAmount,
    thbPerUsdc: order.rate.thbPerUsdc,
    maskedId: order.maskedId,
    expiry: order.quote.expiry,
    createdAt,
    ...(ownerUid ? { ownerUid } : {}),
  };
}

/** Best effort: a history index failure must never stop a quote or payment. */
export async function recordOrderActivity(
  store: Store,
  input: { uid?: string; order: OrderLike; createdAt: number },
): Promise<void> {
  try {
    const snapshot = orderSnapshotOf(input.order.quote.orderId, input.order, input.createdAt, input.uid);
    await store.set(orderSnapshotKey(snapshot.orderId), snapshot);
    await addToIndex(store, addrOrdersKey(snapshot.payer), { id: snapshot.orderId.toLowerCase(), at: snapshot.createdAt });
    if (input.uid) await addToIndex(store, uidOrdersKey(input.uid), { id: snapshot.orderId.toLowerCase(), at: snapshot.createdAt });
  } catch {
    // History can be rebuilt from local records later; never block the money path for it.
  }
}

export async function recordBookingActivity(
  store: Store,
  input: { uid?: string; booking: ActivityBooking },
): Promise<void> {
  try {
    const snapshot: StoredBookingSnapshot = { ...input.booking, ...(input.uid ? { ownerUid: input.uid } : {}) };
    await store.set(bookingSnapshotKey(snapshot.id), snapshot);
    if (input.uid) await addToIndex(store, uidBookingsKey(input.uid), { id: snapshot.id.toLowerCase(), at: snapshot.createdAt });
  } catch {
    // Best effort, as above.
  }
}

function itemRefFromTerms(terms: string): string {
  const line = terms.split("\n").find((text) => text.startsWith("Item: "));
  const item = line?.slice("Item: ".length).trim();
  return item && item.length <= 120 ? item : "Booking";
}

async function indexCandidates(store: Store, key: string, kind: PaymentSource["kind"] | BookingSource["kind"]): Promise<Source[]> {
  const listed = await store.lrange<IndexEntry>(key, 0, INDEX_MAX - 1);
  const out: Source[] = [];
  for (const entry of listed) {
    if (!entry || typeof entry.id !== "string" || typeof entry.at !== "number" || !Number.isFinite(entry.at)) continue;
    const id = cleanId(entry.id);
    if (!id) continue;
    out.push({ kind, id, at: entry.at, key: `${kind}:${id}` });
  }
  return out;
}

async function gatherSources(deps: ActivityDeps, uid: string, wallets: LinkedWallet[]): Promise<Source[]> {
  const store = deps.store;
  const lists: Promise<Source[]>[] = [
    indexCandidates(store, uidOrdersKey(uid), "payment"),
    indexCandidates(store, uidBookingsKey(uid), "booking"),
  ];
  for (const wallet of wallets) {
    lists.push(indexCandidates(store, addrOrdersKey(wallet.address), "payment"));
    lists.push(indexCandidates(store, addrBookingsKey(wallet.address), "booking"));
  }
  const found = (await Promise.all(lists)).flat();
  const unique = new Map<string, Source>();
  for (const source of found) {
    const key = `${source.kind}:${source.id}`;
    const previous = unique.get(key);
    if (!previous || source.at > previous.at) unique.set(key, source);
  }
  for (const wallet of wallets) {
    const items = await listBridgeHistory(store, getAddress(wallet.address), BRIDGE_MAX);
    for (const item of items) {
      const id = item.sourceTx.toLowerCase();
      const key = `bridge:${id}`;
      if (unique.has(key)) continue;
      unique.set(key, { kind: "bridge", id, at: item.createdAt * 1000, key, item });
    }
  }
  return [...unique.values()].sort((a, b) => b.at - a.at || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

async function hydrateOrder(deps: ActivityDeps, id: string): Promise<ActivityPayment | null> {
  let snapshot = await deps.store.get<StoredOrderSnapshot>(orderSnapshotKey(id));
  if (!snapshot) {
    const stored = await deps.store.get<StoredOrder>(orderKey(id as Hex));
    if (!stored) return null;
    const createdAt = deps.now() * 1000;
    snapshot = orderSnapshotOf(stored.quote.orderId, stored, createdAt);
    await deps.store.set(orderSnapshotKey(id), snapshot).catch(() => {});
  }
  let status: HistoryOrderStatus;
  try {
    status = await historyOrderStatus(
      { chain: deps.chain, store: deps.store, now: deps.now },
      {
        quote: {
          orderId: snapshot.orderId,
          thbSatang: snapshot.thbSatang,
          tokenAmount: snapshot.tokenAmount,
          expiry: snapshot.expiry,
        },
        thbPerUsdc: snapshot.thbPerUsdc,
      },
    );
  } catch {
    status = deps.now() > Number(snapshot.expiry) + 60 ? { status: "expired" } : { status: "quoted" };
  }
  return {
    kind: "payment",
    id: snapshot.orderId,
    createdAt: snapshot.createdAt,
    payer: snapshot.payer,
    maskedId: snapshot.maskedId,
    thbSatang: snapshot.thbSatang,
    tokenAmount: snapshot.tokenAmount,
    thbPerUsdc: snapshot.thbPerUsdc,
    expiry: snapshot.expiry,
    status: status.status,
    ...(status.receipt ? { receipt: status.receipt } : {}),
  };
}

async function hydrateBooking(deps: ActivityDeps, id: string): Promise<ActivityBooking | null> {
  const snapshot = await deps.store.get<StoredBookingSnapshot>(bookingSnapshotKey(id));
  if (!snapshot) return null;
  return {
    kind: "booking",
    id: snapshot.id,
    createdAt: snapshot.createdAt,
    itemRef: snapshot.itemRef,
    seller: snapshot.seller,
    amount: snapshot.amount,
    serviceTime: snapshot.serviceTime,
    acceptDeadline: snapshot.acceptDeadline,
    complaintWindow: snapshot.complaintWindow,
    termsHash: snapshot.termsHash,
  };
}

function hydrateBridge(source: BridgeSource): ActivityItem {
  const item = source.item;
  return {
    kind: "bridge",
    id: item.sourceTx,
    createdAt: item.createdAt * 1000,
    updatedAt: item.updatedAt * 1000,
    sender: item.sender,
    ethWei: item.ethWei,
    status: item.status,
    ...(item.tusdOut ? { tusdOut: item.tusdOut } : {}),
    ...(item.swapTxHash ? { swapTxHash: item.swapTxHash } : {}),
    ...(item.payoutTxHash ? { payoutTxHash: item.payoutTxHash } : {}),
  };
}

async function hydrate(deps: ActivityDeps, source: Source): Promise<ActivityItem | null> {
  if (source.kind === "payment") return hydrateOrder(deps, source.id);
  if (source.kind === "booking") return hydrateBooking(deps, source.id);
  return hydrateBridge(source);
}

const encodeCursor = (source: Source) => Buffer.from(JSON.stringify({ at: source.at, key: source.key })).toString("base64url");
function decodeCursor(raw: string): { at: number; key: string } {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as { at?: unknown; key?: unknown };
    if (typeof parsed.at === "number" && Number.isFinite(parsed.at) && typeof parsed.key === "string") {
      return { at: parsed.at, key: parsed.key };
    }
  } catch {
    // Fall through to the single error.
  }
  throw new ApiException("NOT_ALLOWED", "invalid activity cursor", 400);
}

export async function listActivity(
  deps: ActivityDeps,
  uid: string,
  options: { limit?: number; cursor?: string | null } = {},
): Promise<ActivityResponse> {
  const limit = Math.min(50, Math.max(1, Math.trunc(options.limit ?? 20)));
  const wallets = await listLinkedWallets(deps.accountStore, uid);
  const all = await gatherSources(deps, uid, wallets);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;
  const remaining = cursor
    ? all.filter((source) => source.at < cursor.at || (source.at === cursor.at && source.key > cursor.key))
    : all;
  const page = remaining.slice(0, limit);
  const items = (await Promise.all(page.map((source) => hydrate(deps, source)))).filter(
    (item): item is ActivityItem => item !== null,
  );
  const nextCursor = remaining.length > limit && page.length > 0 ? encodeCursor(page[page.length - 1]!) : null;
  return { items, nextCursor };
}

function csvCell(value: string): string {
  // Spreadsheet apps treat leading = + - @ (and tab/CR) as a formula; prefix and quote every cell.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function bookingPayout(status: BookingStatus, ruling: number | undefined, amount: bigint): { refund: bigint; seller: bigint } {
  if (status === "refunded") return { refund: amount, seller: 0n };
  if (status === "released") return { refund: 0n, seller: amount };
  if (status === "ruled") {
    if (ruling === 2) return { refund: amount, seller: 0n };
    if (ruling === 3) {
      const seller = amount / 2n;
      return { refund: amount - seller, seller };
    }
    return { refund: 0n, seller: amount };
  }
  return { refund: 0n, seller: 0n };
}

const HEADER = [
  "kind",
  "id",
  "date",
  "status",
  "title",
  "amount",
  "asset",
  "refunded",
  "wallet",
  "reference",
  "source_tx",
  "swap_tx",
  "payout_tx",
] as const;

/** CSV of every indexed activity row for the account's linked wallets. */
export async function exportActivityCsv(deps: ActivityDeps, uid: string): Promise<string> {
  const wallets = await listLinkedWallets(deps.accountStore, uid);
  const all = (await gatherSources(deps, uid, wallets)).slice(0, EXPORT_MAX);
  const lines: string[] = [HEADER.map(csvCell).join(",")];
  for (const source of all) {
    if (source.kind === "payment") {
      const item = await hydrateOrder(deps, source.id);
      if (!item) continue;
      const amount = formatDecimal(BigInt(item.tokenAmount), 6);
      lines.push(
        [
          "payment",
          item.id,
          new Date(item.createdAt).toISOString(),
          item.status,
          "Quick Pay",
          amount,
          "USDC",
          item.status === "refunded" ? amount : "",
          item.payer,
          item.receipt?.ref ?? "",
          item.receipt?.txHash ?? "",
          "",
          "",
        ].map(csvCell).join(","),
      );
    } else if (source.kind === "booking") {
      const item = await hydrateBooking(deps, source.id);
      if (!item) continue;
      const chain = await deps.chain.booking.getBooking(item.id).catch(() => null);
      const amount = BigInt(item.amount);
      const payout = chain ? bookingPayout(chain.status, chain.ruling, amount) : { refund: 0n, seller: 0n };
      const status = chain ? (chain.ruling !== undefined && chain.status === "ruled" ? `${chain.status}:${chain.ruling}` : chain.status) : "unavailable";
      lines.push(
        [
          "booking",
          item.id,
          new Date(item.createdAt).toISOString(),
          status,
          item.itemRef,
          formatDecimal(amount, 6),
          "USDC",
          payout.refund > 0n ? formatDecimal(payout.refund, 6) : "",
          chain?.payer ?? "",
          chain?.disputeId !== undefined ? `dispute:${chain.disputeId}` : "",
          chain?.txHashes.at(-1) ?? "",
          "",
          chain?.rulingPayout?.txHash ?? "",
        ].map(csvCell).join(","),
      );
    } else {
      const item = hydrateBridge(source);
      if (item.kind !== "bridge") continue;
      lines.push(
        [
          "bridge",
          item.id,
          new Date(item.createdAt).toISOString(),
          item.status,
          "Bridge & Convert",
          formatDecimal(BigInt(item.ethWei), 18),
          "ETH",
          "",
          item.sender,
          item.tusdOut ? `${formatDecimal(BigInt(item.tusdOut), 6)} tUSD` : "",
          item.id,
          item.swapTxHash ?? "",
          item.payoutTxHash ?? "",
        ].map(csvCell).join(","),
      );
    }
  }
  return `${lines.join("\r\n")}\r\n`;
}

/** Sync local records into the indexes after login/linking. Only records proven to belong to the
 * caller's linked wallets (or already owned by this uid) are indexed. */
export async function syncActivity(
  deps: ActivityDeps,
  uid: string,
  input: ActivitySyncRequest,
): Promise<ActivitySyncResponse> {
  const wallets = await listLinkedWallets(deps.accountStore, uid);
  const linked = new Set(wallets.map((wallet) => wallet.address.toLowerCase()));
  let orders = 0;
  let bookings = 0;

  for (const raw of [...new Set(input.orderIds ?? [])]) {
    const id = cleanId(raw);
    if (!id) continue;
    const stored = await deps.store.get<StoredOrder>(orderKey(id as Hex));
    if (!stored) continue;
    const snapshot = await deps.store.get<StoredOrderSnapshot>(orderSnapshotKey(id));
    const payerLinked = linked.has(stored.quote.payer.toLowerCase());
    const owns = snapshot?.ownerUid === uid;
    if (!payerLinked && !owns) continue;
    const final = snapshot ?? orderSnapshotOf(id as Hex, stored, deps.now() * 1000, uid);
    if (!snapshot) await deps.store.set(orderSnapshotKey(id), final);
    await addToIndex(deps.store, uidOrdersKey(uid), { id, at: final.createdAt });
    await addToIndex(deps.store, addrOrdersKey(final.payer), { id, at: final.createdAt });
    orders++;
  }

  for (const inputBooking of input.bookings ?? []) {
    const id = cleanId(inputBooking.id);
    if (!id) continue;
    let snapshot = await deps.store.get<StoredBookingSnapshot>(bookingSnapshotKey(id));
    const chainBooking = await deps.chain.booking.getBooking(id as Hex).catch(() => null);
    const payer = chainBooking?.payer;
    const payerLinked = !!payer && linked.has(payer.toLowerCase());
    const owns = snapshot?.ownerUid === uid;
    if (!payerLinked && !owns) continue;

    if (!snapshot) {
      let terms: string;
      try {
        terms = (await loadBooking(deps.bookingStore, id)).terms;
      } catch {
        continue;
      }
      const offer = await deps.chain.booking.getOffer(id as Hex);
      const termsHash = keccak256(stringToBytes(terms));
      if (offer.termsHash !== zeroHash && offer.termsHash.toLowerCase() !== termsHash.toLowerCase()) continue;
      snapshot = {
        kind: "booking",
        id: id as Hex,
        createdAt: cleanTime(inputBooking.createdAt, deps.now() * 1000),
        itemRef: itemRefFromTerms(terms),
        seller: offer.seller,
        amount: offer.amount.toString(),
        serviceTime: offer.serviceTime.toString(),
        acceptDeadline: offer.acceptDeadline.toString(),
        complaintWindow: offer.complaintWindow.toString(),
        termsHash,
        ownerUid: uid,
      };
      await deps.store.set(bookingSnapshotKey(id), snapshot);
    }
    await addToIndex(deps.store, uidBookingsKey(uid), { id, at: snapshot.createdAt });
    if (payer && isAddress(payer)) {
      await addToIndex(deps.store, addrBookingsKey(getAddress(payer)), { id, at: snapshot.createdAt });
    }
    bookings++;
  }

  return { orders, bookings, linkedWallets: wallets.map((wallet) => wallet.address) };
}

/** Account deletion removes uid-only indexes; public address indexes are kept. */
export async function deleteUidActivity(store: Store, uid: string): Promise<void> {
  await Promise.all([store.del(uidOrdersKey(uid)), store.del(uidBookingsKey(uid))]);
}
