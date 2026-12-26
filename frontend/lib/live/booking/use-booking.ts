"use client";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { usePublicClient } from "wagmi";
import { BOOKING_CHAIN_ID, readBooking } from "./chain.ts";
import { toBookingId } from "./check.ts";

const POLL_MS = 15_000;
const FAST_POLL_MS = 3_000;
const FAST_FOR_MS = 60_000;

// Outside the hook: the screen that sends a transaction may not be the one that waits for it.
const fastUntil = new Map<string, number>();

export function useBooking(id: string) {
  const valid = toBookingId(id);
  const client = usePublicClient({ chainId: BOOKING_CHAIN_ID });
  const query = useQuery({
    queryKey: ["booking", valid],
    queryFn: () => readBooking(client!, valid!),
    enabled: !!valid && !!client,
    // Hidden pages are not polled, and are read again when shown.
    refetchInterval: () => (Date.now() < (fastUntil.get(valid!) ?? 0) ? FAST_POLL_MS : POLL_MS),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: "always",
    // Offline has to show as a failed read, not as a pause.
    networkMode: "always",
    retry: 1,
  });
  const { refetch } = query;
  /** Call after our own transaction. */
  const refresh = useCallback(async () => {
    if (!valid) return;
    fastUntil.set(valid, Date.now() + FAST_FOR_MS);
    await refetch();
  }, [valid, refetch]);

  return {
    /** Null when the chain has none, undefined until it has been read. */
    booking: query.data,
    loading: !!valid && query.isPending,
    /** The last read failed; `booking` is from the last good one. */
    failed: query.isError,
    invalid: !valid,
    refresh,
  };
}
