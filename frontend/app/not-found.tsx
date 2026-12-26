import type { Metadata } from "next";
import Link from "next/link";
import { Bar, Dot, Screen } from "@/components/soi";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Screen>
      <Bar />
      <main className="bk-missing">
        <h1>Page not found<Dot /></h1>
        <p>There is nothing at this address.</p>
        <Link className="btn go" href="/wallet">Go to wallet</Link>
        <Link className="btn line" href="/">Home page</Link>
      </main>
    </Screen>
  );
}
