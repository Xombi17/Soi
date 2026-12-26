import type { Metadata } from "next";
import Link from "next/link";
import { Bar, Screen } from "@/components/soi";
import { BOOKING, QUICKPAY } from "@/lib/flags";
import { exampleOrder } from "@/lib/live/demo";
import { Demo } from "./live";

export const metadata: Metadata = { title: "Transactions and rulings" };

export default async function Page({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order = exampleOrder } = await searchParams;
  const valid = typeof order === "string" && /^0x[0-9a-f]{64}$/i.test(order);
  return (
    <Screen>
      <Bar title="Activity" back="/wallet" />
      {QUICKPAY !== "live" || BOOKING !== "live" ? (
        <main><h1>Test networks are off</h1><Link href="/wallet">Open wallet</Link></main>
      ) : valid ? (
        <Demo id={order.toLowerCase() as `0x${string}`} />
      ) : (
        <main><h1>Invalid order link</h1><Link href="/demo">See the example payment</Link></main>
      )}
    </Screen>
  );
}
