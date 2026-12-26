"use client";
import { useEffect } from "react";
import { Bar, Dot, Screen } from "@/components/soi";

export type Crash = { error: unknown; retry: () => void };

export function Crashed({ error, retry }: Crash) {
  useEffect(() => {
    // Log only a safe label: arbitrary error messages can carry request payloads or tokens.
    const name = error instanceof Error ? error.name : "UnknownError";
    console.error(`Page error: ${name}`);
  }, [error]);
  return (
    <Screen>
      <Bar />
      <main className="bk-missing">
        <h1>Something went wrong<Dot /></h1>
        <p>This screen stopped working. If you were paying, look at your wallet page before you pay again.</p>
        <button type="button" className="btn go" onClick={() => retry()}>Try again</button>
        {/* A full load, so nothing of the broken page is kept. */}
        <a className="btn line" href="/wallet">Go to wallet</a>
      </main>
    </Screen>
  );
}
