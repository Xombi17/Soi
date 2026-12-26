import type { Metadata } from "next";
import { Suspense } from "react";
import { LiveView } from "@/components/flow/live-view";
import "./live.css";

export const metadata: Metadata = {
  title: "Live: how the money moves",
  description: "Watch real test payments and bookings move on their chains, or play a simulation. Shop payouts are simulated.",
};

export default function Page() {
  // The fallback is as tall as the page, so nothing jumps when the choice in the address is read.
  return <Suspense fallback={<main className="lv" />}><LiveView /></Suspense>;
}
