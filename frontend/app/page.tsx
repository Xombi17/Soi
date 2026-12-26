import type { Metadata } from "next";
import Link from "next/link";
import classArt from "@/art/class.webp";
import cup from "@/art/cup.webp";
import lock from "@/art/lock.webp";
import passes from "@/art/passes.webp";
import street from "@/art/street.webp";
import { Bits } from "@/components/bits";
import { HowTabs } from "@/components/how";
import { Facts, PriceTry, Questions, SiteBar } from "@/components/landing";
import { MapCrop } from "@/components/map-art";
import { Drift, Reveal, SmoothScroll } from "@/components/motion";
import { Picture } from "@/components/picture";
import { Art, Dot, Icon, Logo, PageMotion, Track } from "@/components/soi";
import { StreetRoute } from "@/components/street-route";
import { QUICKPAY } from "@/lib/flags";
import { WalletHero } from "@/components/wallet-open";
import "./landing.css";
import "./bits.css";
import "./how.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const LIVE = QUICKPAY === "live";

export default function Landing() {
  return (
    <PageMotion>
      <div className="site" id="top">
        <SmoothScroll />
        <SiteBar />
        <main>
          <WalletHero>
            <div className="hero-words">
              <h1><span className="rise"><span>One wallet.</span></span> <span className="rise"><span>Two ways</span></span> <span className="rise"><span>to travel<Dot /></span></span></h1>
              <p>Scan a Thai QR or protect a booking, and pay in USDC.</p>
              <div className="hero-act">
                <Link className="btn go" href="/wallet">Try the demo <Icon name="out" /></Link>
                <a className="btn line" href="#how">How it works</a>
              </div>
              <p className="mono">Shop payouts are simulated.</p>
            </div>
          </WalletHero>

          <section className="band local" data-place="local">
            <Reveal><h2>Made for travellers. Spend like a local<Dot /></h2></Reveal>
            <Bits />
          </section>

          <section className="band how" id="how" data-place="nimman suandok">
            <HowTabs />
          </section>

          <section className="band any" data-place="thaphae">
            <Reveal>
              <h2>USDC in. Baht on the bill<Dot /></h2>
              <p>{LIVE ? "The shop asks in baht and you pay in USDC. Try the sample below." : "The shop asks in baht and you pay in USDC. Hold something else? Try the sample below. In this demo, swaps are simulated."}</p>
            </Reveal>
            <Reveal><PriceTry /></Reveal>
          </section>

          <section className="way" id="quick-pay" data-place="bazaar">
            <Drift className="way-art" by={90}><Art src={cup} sizes="(min-width: 56rem) min(28vw, 20rem), min(56vw, 14rem)" /></Drift>
            <Reveal>
              <h2>Pay like a local<Dot /></h2>
              <p>Point your camera at a PromptPay QR, see the price in baht and in USDC, and confirm. If the price runs out while you order, you get a new one before anything is sent.</p>
              <p>{LIVE ? "You pay with test USDC on Optimism Sepolia, a test network. The shop is not paid, and every receipt says so." : "In this demo the shop is not paid, and every receipt says so."}</p>
              <Link className="btn ink" href="/scan">Scan to pay <Icon name="go" /></Link>
            </Reveal>
          </section>

          <section className="booking" id="protected-booking">
            <Drift className="booking-map" by={120}><MapCrop /></Drift>
            <div className="booking-in">
              <Reveal>
                <h2>Book without the worry<Dot /></h2>
                <p>A cooking class, a temple tour, a scooter for the day. Your money is held in a contract until it happens, and the seller is paid after.</p>
                <Link className="btn paper" href="/bookings">Book with protection <Icon name="go" /></Link>
              </Reveal>
              <Drift className="booking-art" by={70}><Art src={lock} sizes="(min-width: 56rem) min(18vw, 17rem), min(42vw, 17rem)" /></Drift>
              <Reveal className="booking-track">
                <Track steps={[
                  { title: "You book", note: "The contract holds the money, not the seller.", state: "done" },
                  { title: "It happens", note: "You release the payment, or it goes through 24 hours after the start.", state: "done" },
                  { title: "Or it does not", note: "Report it within those 24 hours. Independent Kleros jurors decide who gets the money. Reporting has a court fee in ETH, and you pay it even if you win.", state: "stopped" },
                ]} />
              </Reveal>
            </div>
          </section>

          <section className="band hosts" data-place="river">
            <Reveal><h2>Good for the other side, too<Dot /></h2></Reveal>
            <div className="hosts-two">
              <Reveal>
                <Drift by={36}><Art src={passes} sizes="(min-width: 40rem) min(45vw, 22rem), min(90vw, 22rem)" /></Drift>
                <h3>Shops</h3>
                <p>Nothing new at the counter. The shop keeps its QR and is meant to receive ordinary baht, without touching a token.</p>
              </Reveal>
              <Reveal>
                <Drift by={36}><Art src={classArt} sizes="(min-width: 40rem) min(45vw, 22rem), min(90vw, 22rem)" /></Drift>
                <h3>Hosts and guides</h3>
                <p>The money is already set aside before the day starts. If a guest reports a problem, the jurors hear the host as well.</p>
              </Reveal>
            </div>
          </section>

          <section className="band honest" data-place="southcity">
            <Reveal><h2>What works today<Dot /></h2><p>This was built for ETHChiangMai 2026. We would rather show you the edges than hide them.</p></Reveal>
            <Reveal className="honest-two">
              <Facts title="Working in the demo" icon="check" items={LIVE ? ["Reading Thai QR codes from a camera or a picture", "Paying with test USDC on Optimism Sepolia, from your own wallet", "A market rate, and a refund if a payout does not finish", "Bookings, reports and all three rulings, still a demo on made-up money"] : ["Reading Thai QR codes from a camera or a picture", "Prices in baht and four tokens", "Every way a payment can stop, and how to get out of it", "Bookings, reports and all three rulings"]} />
              <Facts title="Simulated" icon="info" items={LIVE ? ["Payouts to shops and sellers", "The money: test USDC and test ETH have no value", "Booking still runs on a made-up wallet and balances", "The jurors' decision, which you choose yourself"] : ["The wallet and its balances", "Swaps, top ups and network fees", "Payouts to shops and sellers", "The jurors' decision, which you choose yourself"]} />
            </Reveal>
          </section>

          <section className="band questions" id="questions" data-place="airport">
            <Reveal><h2><abbr title="Frequently asked questions">FAQ</abbr></h2></Reveal>
            <Reveal><Questions /></Reveal>
          </section>

          <section className="last">
            <div className="last-words">
              <h2><span>Next stop</span> Chiang Mai</h2>
              <p>{LIVE ? "Pay for coffee with test USDC, or try booking a cooking class on made-up money." : "Pay for coffee or book a cooking class with demo funds."}</p>
              <Link className="btn" href="/wallet">Open demo wallet <Icon name="out" /></Link>
            </div>
            <div className="last-art">
              <Picture src={street} sizes="(min-width: 56rem) min(58.8vw, 1100px), min(94vw, 495px)" />
              <StreetRoute />
            </div>
          </section>
        </main>
        <footer className="site-foot">
          <div><Logo /><p>Made for ETHChiangMai 2026. This is a prototype, not a licensed payment service. No money reaches a shop.</p></div>
          <nav aria-label="Demo"><Link href="/wallet">Wallet</Link><Link href="/scan">Scan to pay</Link><Link href="/bookings">Bookings</Link><Link href="/test-qr">Make a test QR</Link></nav>
        </footer>
      </div>
    </PageMotion>
  );
}
