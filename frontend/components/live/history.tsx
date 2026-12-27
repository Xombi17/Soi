"use client";
import { useInfiniteQuery, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConnection, usePublicClient } from "wagmi";
import type { ActivityBooking, ActivityBridge, ActivityPayment } from "@ethcm/api";
import { Icon } from "@/components/soi";
import { ACCOUNTS, useUser } from "@/lib/account/session";
import { readActivityPage, readWallets, syncLocalActivity } from "@/lib/account/wallets";
import { BOOKING, QUICKPAY, TUSD_BRIDGE } from "@/lib/flags";
import { request } from "@/lib/live/api";
import { BOOKING_CHAIN_ID, readBooking } from "@/lib/live/booking/chain";
import { tokenAt } from "@/lib/live/chain";
import { toBookingId } from "@/lib/live/booking/check";
import { useStoredBookings } from "@/lib/live/booking/use-bookings";
import {
  activityBooking, activityBridge, activityPayment, bookingEntry, bridgeEntry, paymentEntry, timeOfDay, type Entry,
} from "@/lib/live/history";
import type { BridgeHistoryItem } from "@/lib/live/tusd-bridge";
import { usePayments } from "@/lib/live/use-payments";
import { baht, usdc } from "@/lib/money";

/** Coarse on purpose: it only moves day headings and deadlines, and a faster tick would redraw the whole list. */
function useHalfMinute() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function mergeById<T>(server: readonly T[], local: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of [...server, ...local]) {
    const id = key(item).toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

/**
 * Local records merged with the account's server-backed activity (when logged in and wallets are
 * linked), plus bridge history for the connected wallet. Newest first. Bookings' chain status is
 * always read live; the server only stores their metadata.
 */
export function useHistory(limit?: number) {
  const payments = usePayments();
  const stored = useStoredBookings();
  const { address } = useConnection();
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const now = useHalfMinute();
  const user = useUser();
  const queryClient = useQueryClient();
  const serverOn = ACCOUNTS && !!user && (QUICKPAY === "live" || BOOKING === "live");

  const walletsQuery = useQuery({
    queryKey: ["wallets", user?.uid ?? ""],
    queryFn: readWallets,
    enabled: serverOn,
    retry: 1,
    networkMode: "always",
  });
  const serverActivity = useInfiniteQuery({
    queryKey: ["activity", user?.uid ?? ""],
    queryFn: ({ pageParam, signal }) => readActivityPage(pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: serverOn,
    retry: 1,
    networkMode: "always",
  });

  const syncSignature = `${user?.uid ?? ""}|${(walletsQuery.data ?? []).map((w) => w.address.toLowerCase()).join(",")}`;
  const synced = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!serverOn || !user || !walletsQuery.isSuccess) return;
    const orderIds = payments.slice(0, 50).map((p) => p.orderId);
    const bookings = stored.slice(0, 50).map((b) => ({ id: b.id, createdAt: b.createdAt }));
    if (!orderIds.length && !bookings.length) return;
    const signature = `${syncSignature}|${orderIds.length}|${orderIds[0] ?? ""}|${bookings.length}|${bookings[0]?.id ?? ""}`;
    if (synced.current === signature) return;
    synced.current = signature;
    let cancelled = false;
    syncLocalActivity({
      ...(orderIds.length ? { orderIds } : {}),
      ...(bookings.length ? { bookings } : {}),
    })
      .then(() => { if (!cancelled) void queryClient.invalidateQueries({ queryKey: ["activity", user.uid] }); })
      .catch(() => { if (!cancelled) synced.current = undefined; });
    return () => { cancelled = true; };
  }, [serverOn, user, walletsQuery.isSuccess, syncSignature, payments, stored, queryClient]);

  const serverItems = useMemo(
    () => serverActivity.data?.pages.flatMap((page) => page.items) ?? [],
    [serverActivity.data],
  );
  const serverPayments = useMemo(
    () => serverItems.filter((item): item is ActivityPayment => item.kind === "payment").map(activityPayment),
    [serverItems],
  );
  const serverBookings = useMemo(
    () => serverItems.filter((item): item is ActivityBooking => item.kind === "booking").map(activityBooking),
    [serverItems],
  );
  const serverBridge = useMemo(
    () => serverItems.filter((item): item is ActivityBridge => item.kind === "bridge").map(activityBridge),
    [serverItems],
  );

  const allPayments = useMemo(
    () => (QUICKPAY === "live" ? mergeById(serverPayments, payments, (p) => p.orderId) : []),
    [serverPayments, payments],
  );
  const allStored = useMemo(
    () => (BOOKING === "live" ? mergeById(serverBookings, stored, (b) => b.id) : []),
    [serverBookings, stored],
  );
  const reads = useQueries({
    queries: allStored.map((b) => ({
      // The booking screens' key, so both see one answer.
      queryKey: ["booking", toBookingId(b.id)],
      queryFn: () => readBooking(client!, toBookingId(b.id)!),
      enabled: !!client,
      retry: 1,
      // Offline has to show as a failed read, not as a pause.
      networkMode: "always" as const,
    })),
  });
  const bridge = useQuery({
    queryKey: ["bridge-history", address ?? ""],
    queryFn: ({ signal }) => request<{ items: BridgeHistoryItem[] }>(
      `/api/bridge/history?address=${encodeURIComponent(address ?? "")}`, undefined, 15_000, signal,
    ),
    enabled: TUSD_BRIDGE && !!address,
    retry: 1,
    networkMode: "always",
  });
  const allBridge = useMemo(
    () => (TUSD_BRIDGE ? mergeById(serverBridge, bridge.data?.items ?? [], (item) => item.sourceTx) : []),
    [serverBridge, bridge.data],
  );
  const all = useMemo(() => {
    const local: Entry[] = [
      ...allPayments.map(paymentEntry),
      ...allStored.map((booking, i) => bookingEntry(booking, reads[i]?.data, address, now, reads[i]?.isError)),
      ...allBridge.map(bridgeEntry),
    ];
    return local.sort((a, b) => b.at - a.at);
  }, [allPayments, allStored, allBridge, reads, address, now]);
  const entries = limit === undefined ? all : all.slice(0, limit);

  return {
    entries,
    payments: QUICKPAY === "live" ? allPayments : [],
    now,
    serverOn,
    hasMore: serverOn && !!serverActivity.hasNextPage,
    loadingMore: serverActivity.isFetchingNextPage,
    loadMore: () => {
      if (serverActivity.hasNextPage && !serverActivity.isFetchingNextPage) void serverActivity.fetchNextPage();
    },
  };
}

export function Row({ entry: { kind, title, status, at, satang, usdc: micro, href, amount, partial }, time }: { entry: Entry; time?: boolean }) {
  const token = kind === "booking" ? "USDC" : tokenAt(at);
  const icon = kind === "payment" ? "qr" : kind === "bridge" ? "swap" : "calendar";
  return (
    <li>
      <Link href={href}>
        <i aria-hidden><Icon name={icon} /></i>
        <p><b>{title}</b><span>{status}</span>{partial && <span>Partly refunded</span>}{time && <span>{timeOfDay(at)}</span>}</p>
        <p>{amount !== undefined ? <b>{amount}</b> : satang === undefined ? <b>{usdc(micro)} {token}</b> : <><b>฿{baht(satang)}</b><span>{usdc(micro)} {token}</span></>}</p>
      </Link>
    </li>
  );
}
