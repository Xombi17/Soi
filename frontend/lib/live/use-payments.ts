"use client";
import { useSyncExternalStore } from "react";
import { getPayments, getServerPayments, subscribePayments } from "./payments.ts";

/** Newest first. Empty on the server and during hydration. */
export const usePayments = () => useSyncExternalStore(subscribePayments, getPayments, getServerPayments);
