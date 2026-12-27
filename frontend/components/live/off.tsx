import Link from "next/link";
import { Bar, Screen, Stopped } from "@/components/soi";

export function QuickPayOff({ title }: { title: string }) {
  return (
    <Screen>
      <Bar title={title} back="/wallet" here="scan" />
      <main style={{ paddingTop: "var(--s4)" }}>
        <Stopped main title="Quick Pay is switched off" action={<Link className="btn ink" href="/demo">See disputes</Link>}>Paying a QR is not available right now.</Stopped>
      </main>
    </Screen>
  );
}

export function BookingsOff() {
  return (
    <Screen>
      <Bar title="Bookings" back="/wallet" here="disputes" />
      <main style={{ paddingTop: "var(--s4)" }}>
        <Stopped main title="Bookings are switched off" action={<Link className="btn ink" href="/scan">Scan to pay</Link>}>Booking is not available right now.</Stopped>
      </main>
    </Screen>
  );
}
