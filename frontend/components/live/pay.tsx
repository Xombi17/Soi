"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import type { Hex } from "@ethcm/api";
import { Bar, Screen } from "@/components/soi";
import { getPayments, isFinished } from "@/lib/live/payments";
import { readScanned, saveScanned } from "@/lib/live/scanned";
import { demoPayload } from "@/lib/qr";
import { Review } from "./review";
import { Tracking } from "./tracking";

const never = () => () => {};
const Blank = () => <Screen><Bar title="Review" back="/scan" here="scan" /><main><h1 className="sr">Review payment</h1></main></Screen>;

export default function LivePay() {
  // Everything here depends on what the phone has stored.
  const client = useSyncExternalStore(never, () => true, () => false);
  return client ? <Suspense fallback={<Blank />}><Flow /></Suspense> : <Blank />;
}

function Flow() {
  const router = useRouter();
  const param = useSearchParams().get("order");
  // Read once: a payment that finishes while on screen must not change what the screen is about.
  const [start, setStart] = useState(() => {
    const scanned = readScanned();
    return { scanned, unfinished: scanned ? undefined : getPayments().find((p) => !isFinished(p))?.orderId };
  });
  const [sent, setSent] = useState<Hex>();
  // The address wins over the payment just sent, so another unfinished one can be opened.
  const id = (param as Hex | null) ?? sent ?? start.unfinished;
  const nothing = !id && !start.scanned;
  useEffect(() => { if (nothing) router.replace("/scan", { transitionTypes: ["back"] }); }, [nothing, router]);

  const scanned = start.scanned;
  const retry = scanned && (() => {
    saveScanned(readScanned() ?? scanned);
    setSent(undefined);
    if (param) router.replace("/pay");
  });
  if (id) return <Tracking key={id} id={id} retry={retry} />;
  if (!scanned) return <Blank />;
  const switchToTestShop = (satang: bigint) => {
    const next = { payload: demoPayload(satang), satang, originalPayload: scanned.originalPayload ?? scanned.payload };
    saveScanned(next);
    setStart({ scanned: next, unfinished: undefined });
    window.scrollTo(0, 0);
  };
  // Changing recipients must discard the previous estimate, quote and approval state.
  const active = readScanned() ?? scanned;
  return <Review key={active.payload} scanned={active} onTestShop={switchToTestShop} onSent={setSent} />;
}
