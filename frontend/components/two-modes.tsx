import Link from "next/link";
import cup from "@/art/cup.webp";
import scooter from "@/art/scooter.webp";
import { Reveal } from "@/components/motion";
import { Art, Dot, Icon } from "@/components/soi";
import { satangToUsdcMicro, usdc } from "@/lib/money";

const COFFEE_SATANG = 6000n;
const ESCROW_STEPS = ["Held", "Happens", "Kleros if needed"] as const;

/** Generic geometric QR stand (no bank names or logos). */
function QrStand() {
  return (
    <svg className="mode-qr" viewBox="0 0 112 132" aria-hidden="true">
      <ellipse cx="56" cy="122" rx="46" ry="7" fill="rgb(23 23 20 / 0.12)" />
      <rect x="20" y="108" width="72" height="14" rx="5" fill="#c9a579" stroke="#8f6c45" strokeWidth="1.5" />
      <rect x="16" y="104" width="80" height="11" rx="4" fill="#dfbe91" stroke="#8f6c45" strokeWidth="1.5" />
      <rect x="22" y="12" width="68" height="94" rx="8" fill="#fffdf7" stroke="#c9b99e" strokeWidth="1.5" />
      <rect x="22" y="12" width="68" height="15" rx="8" fill="#2348ee" />
      <rect x="22" y="19" width="68" height="8" fill="#2348ee" />
      <rect x="44" y="17.5" width="24" height="4" rx="2" fill="rgb(255 255 255 / 0.72)" />
      <g transform="translate(32 37)" fill="#171714">
        <rect x="0" y="0" width="14" height="14" rx="2" fill="none" stroke="#171714" strokeWidth="2.5" />
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="34" y="0" width="14" height="14" rx="2" fill="none" stroke="#171714" strokeWidth="2.5" />
        <rect x="38" y="4" width="6" height="6" rx="1" />
        <rect x="0" y="34" width="14" height="14" rx="2" fill="none" stroke="#171714" strokeWidth="2.5" />
        <rect x="4" y="38" width="6" height="6" rx="1" />
        <rect x="20" y="2" width="4" height="4" rx="0.8" />
        <rect x="26" y="6" width="4" height="4" rx="0.8" />
        <rect x="20" y="10" width="4" height="4" rx="0.8" />
        <rect x="2" y="20" width="4" height="4" rx="0.8" />
        <rect x="10" y="20" width="8" height="4" rx="0.8" />
        <rect x="22" y="18" width="6" height="6" rx="1" fill="#ff692c" />
        <rect x="32" y="20" width="4" height="4" rx="0.8" />
        <rect x="40" y="20" width="8" height="4" rx="0.8" />
        <rect x="6" y="26" width="4" height="4" rx="0.8" />
        <rect x="16" y="28" width="6" height="4" rx="0.8" />
        <rect x="28" y="26" width="4" height="8" rx="0.8" />
        <rect x="36" y="28" width="6" height="4" rx="0.8" />
        <rect x="44" y="28" width="4" height="4" rx="0.8" />
        <rect x="20" y="36" width="4" height="4" rx="0.8" />
        <rect x="26" y="40" width="8" height="4" rx="0.8" />
        <rect x="36" y="36" width="12" height="4" rx="0.8" />
        <rect x="20" y="44" width="4" height="4" rx="0.8" />
        <rect x="38" y="44" width="4" height="4" rx="0.8" />
        <rect x="44" y="44" width="4" height="4" rx="0.8" />
      </g>
      <rect x="42" y="94" width="28" height="3.5" rx="1.75" fill="#cfc7b6" />
    </svg>
  );
}

/** Stylized phone aiming a cobalt scan frame toward the QR stand. */
function ScanPhone() {
  return (
    <svg className="mode-phone" viewBox="0 0 96 144" aria-hidden="true">
      <defs>
        <linearGradient id="mode-beam" x1="1" y1="0.5" x2="0" y2="0.5">
          <stop offset="0%" stopColor="#2348ee" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#2348ee" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points="30,38 0,24 0,104 30,90" fill="url(#mode-beam)" />
      <ellipse cx="56" cy="134" rx="30" ry="6" fill="rgb(23 23 20 / 0.14)" />
      <rect x="28" y="122" width="54" height="10" rx="5" fill="#2c2b26" />
      <path d="M51 124h12l-3-16H54z" fill="#3f3d36" />
      <g transform="rotate(-7 54 68)">
        <rect x="28" y="10" width="52" height="104" rx="10" fill="#171714" stroke="#3c3a33" strokeWidth="1.5" />
        <rect x="32" y="15" width="44" height="94" rx="7" fill="#0d1b5c" />
        <rect x="47" y="19" width="14" height="3" rx="1.5" fill="#171714" />
        <path d="M41 44h8M41 44v8M67 44h-8M67 44v8M41 78h8M41 78v-8M67 78h-8M67 78v-8" fill="none" stroke="#8fb0ff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <line className="mode-scanline" x1="42" y1="61" x2="66" y2="61" stroke="#ff692c" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="44" y="92" width="20" height="4" rx="2" fill="rgb(255 255 255 / 0.35)" />
      </g>
    </svg>
  );
}

/** Frosted escrow shield badge with a persimmon padlock. */
function EscrowBadge() {
  return (
    <div className="mode-shield" aria-hidden="true">
      <svg viewBox="0 0 40 44">
        <path d="M20 2L5 8.5v11.8c0 9.6 6.4 17.6 15 21.7 8.6-4.1 15-12.1 15-21.7V8.5L20 2z" fill="#fffdf7" stroke="#ffffff" strokeWidth="1.5" />
        <path d="M15.5 21v-3a4.5 4.5 0 019 0v3" fill="none" stroke="#171714" strokeWidth="2.4" strokeLinecap="round" />
        <rect x="12.5" y="20.5" width="15" height="12" rx="3" fill="#ff692c" stroke="#171714" strokeWidth="1.5" />
        <circle cx="20" cy="26.5" r="1.75" fill="#171714" />
      </svg>
    </div>
  );
}

/** Smooth translucent glass dome SVG (consistent across all browsers). */
function GlassDome() {
  return (
    <svg className="mode-dome" viewBox="0 0 320 210" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="dome-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.22" />
          <stop offset="62%" stopColor="#ffffff" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0.18" />
        </linearGradient>
        <radialGradient id="dome-shine" cx="32%" cy="28%" r="42%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d="M24 190 C24 72 82 14 160 14 C238 14 296 72 296 190 C296 200 238 206 160 206 C82 206 24 200 24 190 Z" fill="url(#dome-fill)" stroke="#ffffff" strokeOpacity="0.62" strokeWidth="1.75" />
      <path d="M24 190 C24 72 82 14 160 14 C238 14 296 72 296 190 C296 200 238 206 160 206 C82 206 24 200 24 190 Z" fill="url(#dome-shine)" />
      <path d="M72 96 C82 58 108 36 138 30" stroke="#ffffff" strokeOpacity="0.58" strokeWidth="4" strokeLinecap="round" />
      <circle cx="66" cy="112" r="3" fill="#ffffff" fillOpacity="0.55" />
    </svg>
  );
}

export function TwoModes() {
  const sampleUsdc = usdc(satangToUsdcMicro(COFFEE_SATANG));

  return (
    <section className="band modes" id="modes" data-place="bazaar" aria-labelledby="modes-title">
      <Reveal className="modes-head">
        <p className="mono modes-kicker">Two ways to pay</p>
        <h2 id="modes-title">One wallet. Two modes<Dot /></h2>
      </Reveal>

      <Reveal className="modes-grid">
        <article className="mode-card mode-pay" id="quick-pay">
          <p className="mode-pill">Quick Pay</p>
          <h3>Pay like a local<Dot /></h3>

          <div className="mode-scene mode-pay-scene" aria-hidden="true">
            <div className="mode-plinth" />
            <div className="mode-pay-items">
              <Art className="mode-cup" src={cup} sizes="(min-width: 56rem) 220px, 34vw" />
              <QrStand />
              <ScanPhone />
            </div>
          </div>

          <p className="mode-copy">Scan any Thai PromptPay QR. Pay in your token.</p>

          <div className="mode-foot">
            <span className="mode-rate mono">฿60.00 → {sampleUsdc} USDC</span>
            <Link className="btn ink" href="/scan">Scan to pay <Icon name="go" /></Link>
          </div>
        </article>

        <article className="mode-card mode-book" id="protected-booking">
          <p className="mode-pill">Protected Booking</p>
          <h3>Book without worry<Dot /></h3>

          <div className="mode-scene mode-book-scene" aria-hidden="true">
            <div className="mode-dome-wrap">
              <div className="mode-pad" />
              <Art className="mode-scooter" src={scooter} sizes="(min-width: 56rem) 420px, 70vw" />
              <GlassDome />
              <EscrowBadge />
            </div>
          </div>

          <p className="mode-copy">Escrow holds your funds until it happens.</p>

          <div className="mode-foot">
            <ol className="mode-steps" aria-label="Booking steps">
              {ESCROW_STEPS.map((label) => (
                <li key={label}><i aria-hidden /><span>{label}</span></li>
              ))}
            </ol>
            <Link className="btn paper" href="/bookings">Book protected <Icon name="go" /></Link>
          </div>
        </article>
      </Reveal>
    </section>
  );
}
