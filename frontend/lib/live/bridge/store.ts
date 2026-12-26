import type { Hex } from "@ethcm/api";
import type { Side } from "./routes.ts";
import { deviceStorage } from "../../account/session.ts";

/** One move started on this device. `createdAt` is milliseconds; `startBlock` is on the source chain. */
export type Transfer = {
  id: string;
  owner: Hex;
  from: Side;
  amount: bigint;
  maxFee: bigint;
  startBlock: bigint;
  createdAt: number;
  hash?: Hex;
  finishHash?: Hex;
  mintHash?: Hex;
  state?: "arrived" | "failed";
  /** Put away by the person. Kept, so that a later search cannot take its hash for another transfer's. */
  closed?: boolean;
};

const KEY = "ethcm.moves.v1";
const MAX_KEPT = 20;
const EMPTY: readonly Transfer[] = [];

const isHex = (v: unknown, bytes: number): v is Hex =>
  typeof v === "string" && v.length === 2 + bytes * 2 && /^0x[0-9a-fA-F]+$/.test(v);
const isDecimal = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);
const optionalHash = (v: unknown) => (isHex(v, 32) ? v : undefined);

function readEntry(v: unknown): Transfer | undefined {
  const t = v as Record<keyof Transfer, unknown> | null;
  if (!t || typeof t !== "object") return undefined;
  if (typeof t.id !== "string" || typeof t.createdAt !== "number" || !isHex(t.owner, 20)) return undefined;
  if (t.from !== "optimism" && t.from !== "arbitrum") return undefined;
  if (!isDecimal(t.amount) || !isDecimal(t.maxFee) || !isDecimal(t.startBlock)) return undefined;
  return {
    id: t.id, owner: t.owner, from: t.from, createdAt: t.createdAt,
    amount: BigInt(t.amount), maxFee: BigInt(t.maxFee), startBlock: BigInt(t.startBlock),
    hash: optionalHash(t.hash), finishHash: optionalHash(t.finishHash), mintHash: optionalHash(t.mintHash),
    state: t.state === "arrived" || t.state === "failed" ? t.state : undefined,
    closed: t.closed === true || undefined,
  };
}

function decode(raw: string | null): readonly Transfer[] {
  if (!raw) return EMPTY;
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.map(readEntry).filter((t) => t !== undefined) : EMPTY;
  } catch {
    return EMPTY;
  }
}

const encode = (list: readonly Transfer[]) => JSON.stringify(list, (_, v) => (typeof v === "bigint" ? v.toString() : v));

/** Still to be watched. */
export const isOpen = (t: Transfer) => !t.state && !t.closed;

export type MoveStorage = Pick<Storage, "getItem" | "setItem">;

export function createTransferStore(storage: () => MoveStorage | undefined) {
  const listeners = new Set<() => void>();
  // Holds the list for this tab when the browser refuses to write it.
  let unsaved: string | null = null;
  let seen: string | null = null;
  let snapshot: readonly Transfer[] = EMPTY;

  const raw = () => {
    if (unsaved !== null) return unsaved;
    try {
      return storage()?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  };

  /** Newest first. The same array comes back until something changes. */
  function list(): readonly Transfer[] {
    const next = raw();
    if (next !== seen) {
      seen = next;
      snapshot = decode(next);
    }
    return snapshot;
  }

  /** False when it could only be kept in memory. */
  function write(transfers: readonly Transfer[]): boolean {
    // Only finished or closed ones may be dropped.
    let spare = MAX_KEPT - transfers.filter(isOpen).length;
    const text = encode(transfers.filter((t) => isOpen(t) || spare-- > 0));
    try {
      const target = storage();
      if (!target) throw new Error("no storage");
      target.setItem(KEY, text);
      unsaved = null;
    } catch {
      unsaved = text;
    }
    listeners.forEach((listener) => listener());
    return unsaved === null;
  }

  return {
    list,
    get: (id: string) => list().find((t) => t.id === id),
    /** Adds, or replaces the one with the same id. */
    save(transfer: Transfer): boolean {
      const all = list();
      return write(all.some((t) => t.id === transfer.id) ? all.map((t) => (t.id === transfer.id ? transfer : t)) : [transfer, ...all]);
    },
    remove: (id: string): boolean => write(list().filter((t) => t.id !== id)),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Another tab's changes.
      globalThis.addEventListener?.("storage", listener);
      return () => {
        listeners.delete(listener);
        globalThis.removeEventListener?.("storage", listener);
      };
    },
  };
}

const store = createTransferStore(deviceStorage);

export const getTransfers = store.list;
export const getTransfer = store.get;
export const saveTransfer = store.save;
export const removeTransfer = store.remove;
export const subscribeTransfers = store.subscribe;
export const getServerTransfers = () => EMPTY;
