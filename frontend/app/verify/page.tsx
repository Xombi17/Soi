import type { Metadata } from "next";
import { Suspense } from "react";
import { Check } from "@/components/verify/check";
import { Bar, Screen } from "@/components/soi";
import "./verify.css";

export const metadata: Metadata = { title: "Traveller check" };

export default function Page() {
  return (
    <Suspense fallback={<Screen><Bar title="Traveller check" back="/" here="wallet" demo /><main><h1 className="sr">Traveller check</h1></main></Screen>}>
      <Check />
    </Suspense>
  );
}
