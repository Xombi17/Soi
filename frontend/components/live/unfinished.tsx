"use client";
import Link from "next/link";
import { Icon } from "@/components/soi";
import { isFinished } from "@/lib/live/payments";
import { usePayments } from "@/lib/live/use-payments";
import { baht } from "@/lib/money";

export function Unfinished() {
  const payment = usePayments().find((p) => !isFinished(p));
  if (!payment) return null;
  return (
    <Link className="note" data-loud href={`/pay?order=${payment.orderId}`}>
      <Icon name="clock" /><span>Your ฿{baht(payment.satang)} payment is not finished. Check it</span><Icon name="go" />
    </Link>
  );
}
