import type { CSSProperties, ReactNode } from "react";

/** The room every screen shares: beams from above and a faint grid. */
export const Room = () => <div className="room" aria-hidden><i /><i /><i /></div>;

/** One lit slab. Height is a CSS length; children sit above the lip. */
export function Pillar({ h, lit = true, halt, drain = 1, children }: { h: string; lit?: boolean; halt?: boolean; drain?: number; children?: ReactNode }) {
  return (
    <div className="pillar" data-lit={lit || undefined} data-halt={halt || undefined} style={{ "--h": h, "--drain": drain } as CSSProperties}>
      {children && <div className="pillar-top">{children}</div>}
      <i className="lip" /><i className="curtain" />
    </div>
  );
}

/** Three slabs stepping down towards the centre of the screen. */
export const Stairs = ({ side }: { side: "left" | "right" }) => (
  <div className={`stairs ${side}`} aria-hidden><Pillar h="100%" /><Pillar h="78%" /><Pillar h="56%" /></div>
);

export const Mark = () => (
  <svg className="mark" viewBox="0 0 24 24" aria-hidden><path d="M2 15l6-1.5V22H2zM9 9.5L15 8v14H9zM16 4l6-1.5V22h-6z" fill="currentColor" /></svg>
);
