"use client";
import Link from "next/link";
import { DemoRows } from "@/components/demo-rows";
import { Bar, Dot, Screen, Tabs } from "@/components/soi";
import { useStore } from "@/lib/store";

export default function DemoActivity() {
  const { activity } = useStore();
  return (
    <Screen className="split history">
      <Bar here="activity" />
      <main>
        <section className="split-lead">
          <h1>Activity<Dot /></h1>
          <p className="history-quiet">Practice data. It is gone when you reload the page.</p>
        </section>
        <section className="split-body">
          {activity.length === 0 ? <p className="empty">Nothing yet. No shop nearby? <Link href="/test-qr">Make a test QR</Link> and pay it.</p> : <DemoRows list={activity} />}
        </section>
      </main>
      <Tabs here="activity" />
    </Screen>
  );
}
