import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { Mark } from "@/components/mark";
import { Arrive } from "@/components/motion";
import { Picture, type StaticImageData } from "@/components/picture";
import { APP_NAME } from "@/lib/config";
import { BOOKING, QUICKPAY } from "@/lib/flags";

export const Logo = () => <span className="logo"><Mark className="logo-mark" />{APP_NAME}</span>;
/** The full stop that ends every screen title. */
export const Dot = () => <span className="dot" aria-hidden>.</span>;

const PATHS = {
  back: "M20 12H4M11 5l-7 7 7 7",
  go: "M4 12h16M13 5l7 7-7 7",
  out: "M6 18L18 6M8 6h10v10",
  scan: "M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3M7 12h10",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  picture: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.5 9h.01",
  paste: "M8 5H5v16h14V5h-3M8 3h8v4H8zM8 12h8M8 16h5",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v2M14 20h2M18 18h2v2",
  network: "M12 3l9 5-9 5-9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
  rate: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  fee: "M7 7h.01M17 17h.01M18 6L6 18",
  wallet: "M4 7h16v13H4zM4 7l12-4v4M15 13.5h1.5",
  cup: "M5 9h11v6a4 4 0 01-4 4H9a4 4 0 01-4-4zM16 10h2a2 2 0 010 5h-2M8 3v3M12 3v3",
  clock: "M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l3 2M10 2h4",
  info: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.5h.01",
  alert: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v6M12 16.5h.01",
  check: "M5 12.5l4.5 4.5L19 7",
  plus: "M12 5v14M5 12h14",
  swap: "M8 5v14M4 15l4 4 4-4M16 19V5M12 9l4-4 4 4",
  again: "M20 12a8 8 0 11-2.6-5.9M20 3v5h-5",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  pot: "M5 11h14v6a3 3 0 01-3 3H8a3 3 0 01-3-3zM2 13h3M19 13h3M4 11c1-3 4-4 8-4s7 1 8 4M12 7V5",
  scooter: "M6 20a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18 20a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8.500 17.500H15l3-3-3-9h-3M8 12H3",
  hill: "M2 19L9 7l4 6 2-3 7 9z",
  scales: "M12 4v16M8 20h8M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z",
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name }: { name: IconName }) => (
  <svg className="icon" data-icon={name} viewBox="0 0 24 24" aria-hidden><path d={PATHS[name]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/** Rendered objects. They repeat what the text says, so they carry no alt text. */
export const Art = ({ className, ...rest }: { src: StaticImageData; sizes: string; className?: string; first?: boolean }) => (
  <Picture {...rest} className={className ? `art ${className}` : "art"} />
);

const PLACES = [["wallet", "/wallet", "Wallet"], ["scan", "/scan", "Scan to pay"], ["disputes", "/demo", "Disputes"], ["activity", "/activity", "Activity"]] as const;

/** App header. On wide screens it also carries the app's places. `demo` is for screens that are acted out in every build. */
export function Bar({ title, back, here, demo }: { title?: string; back?: string; here?: (typeof PLACES)[number][0]; demo?: boolean }) {
  return (
    <ViewTransition name="bar" share="bar" default="none">
      <header className="bar">
        {back ? <Link className="bar-back" href={back} transitionTypes={["back"]} aria-label="Back"><Icon name="back" /></Link> : null}
        <Link className="bar-logo" href="/" transitionTypes={["back"]} aria-label={`${APP_NAME} home page`} data-alone={!back || undefined}><Logo /></Link>
        {title && <p className="bar-title">{title}</p>}
        <nav className="bar-nav" aria-label="App">
          {PLACES.map(([id, href, name]) => (
            <Link key={id} href={href} transitionTypes={["tab"]} aria-current={here === id ? "page" : undefined}>
              {name}{here === id && <ViewTransition name="here" share="here" default="none"><i aria-hidden /></ViewTransition>}
            </Link>
          ))}
        </nav>
        <span className="bar-demo">{!demo && (here === "disputes" || (here === "activity" && QUICKPAY !== "live") ? BOOKING : QUICKPAY) === "live" ? "Testnet" : "Practice"}</span>
      </header>
    </ViewTransition>
  );
}

const TABS = [["wallet", "/wallet", "Home", "wallet"], ["scan", "/scan", "Scan", "scan"], ["disputes", "/demo", "Disputes", "scales"], ["activity", "/activity", "Activity", "clock"]] as const;

/** The app's places on a phone. Wide screens carry them in the header. */
export const Tabs = ({ here }: { here: (typeof TABS)[number][0] }) => (
  <ViewTransition name="tabs" share="tabs" default="none">
    <nav className="tabs" aria-label="Main">
      {TABS.map(([id, href, name, icon]) => (
        <Link key={id} href={href} transitionTypes={["tab"]} data-scan-tab={id === "scan" || undefined} aria-current={here === id ? "page" : undefined}><Icon name={icon} />{name}</Link>
      ))}
    </nav>
  </ViewTransition>
);

/** How a whole page comes and goes. The header above it stays put. */
export const PageMotion = ({ children }: { children: ReactNode }) => {
  const how = { back: "page-back", tab: "page-tab", default: "page-on" };
  return <ViewTransition enter={how} exit={how} default="none">{children}</ViewTransition>;
};

/** `ground` paints the whole window: paper by default, blue while money moves, ink for camera and rulings. */
export const Screen = ({ ground = "paper", className, children }: { ground?: "paper" | "blue" | "ink"; className?: string; children: ReactNode }) => (
  <PageMotion><Arrive className={className ? `screen ${className}` : "screen"} data-ground={ground}>{children}</Arrive></PageMotion>
);

export const Rows = ({ rows }: { rows: [IconName, string, ReactNode][] }) => (
  <dl className="rows">{rows.map(([icon, k, v]) => <div key={k}><dt><Icon name={icon} />{k}</dt><dd>{v}</dd></div>)}</dl>
);

export type Step = { title: string; note?: ReactNode; state: "done" | "now" | "next" | "stopped" };
export const Track = ({ steps }: { steps: Step[] }) => (
  <ol className="track">
    {steps.map((s) => (
      <li key={s.title} data-state={s.state} aria-current={s.state === "now" ? "step" : undefined}>
        <i aria-hidden>{s.state === "done" ? <Icon name="check" /> : s.state === "stopped" ? "!" : null}</i>
        <div><b>{s.title}</b>{s.note && <span>{s.note}</span>}</div>
      </li>
    ))}
  </ol>
);

/** Something to know (`Note`) or something that stopped the person (`Stopped`), which always offers the way out. */
export const Note = ({ icon = "info", loud, children }: { icon?: IconName; loud?: boolean; children: ReactNode }) => (
  <p className="note" data-loud={loud || undefined}><Icon name={icon} /><span>{children}</span></p>
);
/** `main` where it is the screen's only heading. */
export const Stopped = ({ title, children, action, main }: { title: string; children: ReactNode; action?: ReactNode; main?: boolean }) => {
  const Title = main ? "h1" : "h2";
  return <div className="stopped"><Icon name="alert" /><div><Title>{title}</Title><p>{children}</p></div>{action}</div>;
};
