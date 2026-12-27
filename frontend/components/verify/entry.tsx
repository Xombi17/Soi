"use client";
import Link from "next/link";
import { Icon } from "@/components/soi";
import { useOutcome, VERIFY_HREF } from "@/lib/verify";
import "./entry.css";

const STATE = { approved: "Setup complete", pending: "Setup pending", expired: "Stay information expired", mismatch: "Review your photos" };

/** The wallet's one line about the check. */
export function CheckEntry() {
  const outcome = useOutcome();
  if (outcome === undefined) return null;
  return (
    <Link className="vf-entry" href={VERIFY_HREF} data-state={outcome ?? "none"}>
      <i aria-hidden><Icon name={outcome === "approved" ? "check" : outcome ? "clock" : "file"} /></i>
      <p><b>Traveller profile</b><span>{outcome ? STATE[outcome] : "Not done yet"}</span></p>
      <Icon name="go" />
    </Link>
  );
}
