"use client";
import Link from "next/link";
import { Icon } from "@/components/soi";
import { useOutcome, VERIFY_HREF } from "@/lib/verify";
import "./entry.css";

const STATE = { approved: "Done (simulated)", pending: "Still open", expired: "Needs another try", mismatch: "Needs another try" };

/** The wallet's one line about the check. */
export function CheckEntry() {
  const outcome = useOutcome();
  if (outcome === undefined) return null;
  return (
    <Link className="vf-entry" href={VERIFY_HREF} data-state={outcome ?? "none"}>
      <i aria-hidden><Icon name={outcome === "approved" ? "check" : outcome ? "clock" : "file"} /></i>
      <p><b>Traveller check</b><span>{outcome ? STATE[outcome] : "Not done yet"}</span></p>
      <Icon name="go" />
    </Link>
  );
}
