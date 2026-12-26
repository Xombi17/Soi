"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function Tabs() {
  const path = usePathname();
  if (path !== "/" && path !== "/top-up") return null;
  return (
    <nav className="tabs" aria-label="Main">
      <Link href="/" aria-current={path === "/" ? "page" : undefined}>Pay</Link>
      <Link href="/top-up" aria-current={path === "/top-up" ? "page" : undefined}>Top Up</Link>
    </nav>
  );
}
