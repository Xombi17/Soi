import type { Metadata } from "next";
import Link from "next/link";
import street from "@/art/street.webp";
import { EnterApp } from "@/components/account/cta";
import { Bits } from "@/components/bits";
import { HowTabs } from "@/components/how";
import { Questions, SiteBar } from "@/components/landing";
import { Reveal, SmoothScroll } from "@/components/motion";
import { Picture } from "@/components/picture";
import { Dot, Icon, Logo, PageMotion } from "@/components/soi";
import { StreetRoute } from "@/components/street-route";
import { PayPass } from "@/components/pay-pass";
import { WalletHero } from "@/components/wallet-open";
import { QUICKPAY } from "@/lib/flags";
import "./landing.css";
import "./bits.css";
import "./how.css";
import "./two-modes.css";

const LIVE = QUICKPAY === "live";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Landing() {
  return (
    <PageMotion>
      <div className="site" id="top">
        <SmoothScroll />
        <SiteBar />
        <main>
          <WalletHero>
            <Reveal className="hero-words">
              <h1><span className="rise"><span>One wallet.</span></span> <span className="rise"><span>Scan like</span></span> <span className="rise"><span>a local<Dot /></span></span></h1>
              <p>Scan a Thai QR and pay in tUSD.</p>
              <div className="hero-act">
                <EnterApp className="btn go" />
                <a className="btn line" href="#how">How it works</a>
              </div>
              <p className="mono">No money is sent to shops</p>
            </Reveal>
          </WalletHero>

          <section className="band local" id="features" data-place="local">
            <Reveal><h2 data-scan>Scan, check, pay<Dot /></h2></Reveal>
            <Bits />
          </section>

          <section className="band how" id="how" data-place="nimman suandok">
            <HowTabs />
          </section>

          <PayPass />

          <section className="band questions" id="faq" data-place="airport">
            <Reveal><h2 data-scan><abbr title="Frequently asked questions">FAQ</abbr></h2></Reveal>
            <Questions />
          </section>

          <Reveal as="section" className="last">
            <div className="last-words">
              <h2><span>Next stop</span> Chiang Mai</h2>
              <p>Try a coffee payment with test funds</p>
              <Link className="btn" href="/wallet">Open wallet <Icon name="out" /></Link>
            </div>
            <div className="last-art">
              <Picture src={street} sizes="(min-width: 56rem) min(58.8vw, 1100px), min(94vw, 495px)" />
              <StreetRoute />
            </div>
          </Reveal>
        </main>
        <footer className="site-foot" id="footer">
          <div className="site-foot-main">
            <a href="#top" className="site-foot-home" aria-label="Soi, back to top">
              <Reveal className="site-foot-mark"><Logo /></Reveal>
              <span className="site-foot-top">Back to top <span aria-hidden="true">↑</span></span>
            </a>
            <div className="site-foot-links">
              <nav aria-labelledby="footer-explore">
                <h2 id="footer-explore">Explore</h2>
                <ul>
                  <li><a href="#features">Features</a></li>
                  <li><a href="#how">How it works</a></li>
                  <li><a href="#modes">Scan to pay</a></li>
                  <li><a href="#faq">FAQ</a></li>
                </ul>
              </nav>
              <nav aria-labelledby="footer-app">
                <h2 id="footer-app">Use Soi</h2>
                <ul>
                  <li><Link href="/wallet">Wallet</Link></li>
                  <li><Link href="/scan">Scan to pay</Link></li>
                  <li><Link href="/demo">Disputes</Link></li>
                  <li><Link href="/test-qr">Make a test QR</Link></li>
                </ul>
              </nav>
            </div>
          </div>
          <div className="site-foot-meta">
            <p>Made for ETHChiangMai 2026</p>
            <p>Test payments only</p>
          </div>
        </footer>
      </div>
    </PageMotion>
  );
}
