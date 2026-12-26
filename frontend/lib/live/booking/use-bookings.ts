"use client";
import { useSyncExternalStore } from "react";
import { getBookings, getServerBookings, subscribeBookings } from "./store.ts";

/** Newest first. Empty on the server and during hydration. */
export const useStoredBookings = () => useSyncExternalStore(subscribeBookings, getBookings, getServerBookings);
