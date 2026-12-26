"use client";
import Link from "next/link";
import { BOOKING, QUICKPAY } from "@/lib/flags";
import { MIN_AMOUNT } from "@/lib/live/bridge/amounts";
import { useWallet } from "./connect";

const BOTH = QUICKPAY === "live" && BOOKING === "live";

/** Offered when the other network holds enough to cover what is missing on this one. */
export function MoveLink({ to, short }: { to: "optimism" | "arbitrum"; short: bigint }) {
  return BOTH ? <Offer to={to} short={short} /> : null;
}

function Offer({ to, short }: { to: "optimism" | "arbitrum"; short: bigint }) {
  const other = useWallet(to === "arbitrum" ? "quickpay" : "booking");
  // Room for Circle's fee on top of what is missing.
  if (other.usdc === undefined || other.usdc < short + MIN_AMOUNT) return null;
  return <Link className="btn ink" href={`/top-up?to=${to}#move`}>Move USDC from {to === "arbitrum" ? "Optimism" : "Arbitrum"}</Link>;
}
