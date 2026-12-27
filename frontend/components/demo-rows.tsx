import { Icon } from "@/components/soi";
import { baht, usdc } from "@/lib/money";
import type { Activity } from "@/lib/store";

/** The practice wallet's list, newest first. */
export const DemoRows = ({ list }: { list: Activity[] }) => (
  <ul className="activity">
    {list.map((a, i) => (
      <li key={a.id} className={i === 0 ? "pop" : undefined}><i aria-hidden><Icon name={a.icon} /></i><p><b>{a.title}</b><span>{a.note}</span></p>
        <p><b>{a.paid ? `−${a.paid}` : `${a.micro < 0n ? `−${usdc(-a.micro)}` : `+${usdc(a.micro)}`} tUSD`}</b>{a.satang !== undefined && <span>฿{baht(a.satang)}</span>}</p></li>
    ))}
  </ul>
);
