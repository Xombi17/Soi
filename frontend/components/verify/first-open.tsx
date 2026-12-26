"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { isEntrance, useOutcome, VERIFY_HREF } from "@/lib/verify";
import "./first-open.css";

/** Sends a first visit to the traveller check, covering the screen it came in by. */
export function FirstOpen() {
  const path = usePathname();
  const router = useRouter();
  const away = useOutcome() === null && isEntrance(path);
  useEffect(() => { if (away) router.replace(`${VERIFY_HREF}?next=${path}`); }, [away, path, router]);
  return away ? <div className="vf-cover" aria-hidden /> : null;
}
