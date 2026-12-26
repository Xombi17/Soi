"use client";

import { Copy } from "./copy";
import styles from "./reference-details.module.css";

export type ReferenceDetail = readonly [label: string, value: string | undefined, href?: string];

export function ReferenceDetails({ rows }: { rows: readonly ReferenceDetail[] }) {
  return (
    <dl className={styles.references}>
      {rows.map(([label, value, href]) => value && (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {href ? <a className="mono" href={href} target="_blank" rel="noreferrer">{value}</a> : <code>{value}</code>}
            <Copy text={value} label={`Copy ${label.toLowerCase()}`} className={styles.copy} iconOnly />
          </dd>
        </div>
      ))}
    </dl>
  );
}
