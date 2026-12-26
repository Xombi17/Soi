"use client";
import Link from "next/link";
import { Icon } from "@/components/soi";
import { getOwner, useUser } from "@/lib/account/session";

/** The landing page's way in: sign up on a new device, log in on a known one, otherwise the wallet. */
export function EnterApp({ className, onClick }: { className: string; onClick?: () => void }) {
  const user = useUser();
  // `undefined`: not known yet, or a build with no accounts. The wallet sends on whoever still has to log in.
  const [href, label] = user !== null ? ["/wallet", "Open wallet"] : getOwner() ? ["/login", "Log in"] : ["/signup", "Sign up"];
  return <Link className={className} href={href} onClick={onClick}>{label} <Icon name="out" /></Link>;
}
