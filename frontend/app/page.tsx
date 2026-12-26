import type { Metadata } from "next";
import Link from "next/link";
import classArt from "@/art/class.webp";
import cup from "@/art/cup.webp";
import lock from "@/art/lock-cut.webp";
import passes from "@/art/passes.webp";
import { Facts, HowTabs, PriceTry, Questions, SiteBar } from "@/components/landing";
import { Drift, Reveal, SmoothScroll } from "@/components/motion";
import { Qr } from "@/components/qr";
import { Art, Dot, Icon, Logo, PageMotion, Track } from "@/components/soi";
import { TokenCoin } from "@/components/token";
import { WalletHero } from "@/components/wallet-open";
import "./landing.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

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
              <p>Scan a Thai QR or protect a booking, with the token you already hold.</p>
              <div className="hero-act">
                <Link className="btn go" href="/wallet">Try the demo <Icon name="out" /></Link>
                <a className="btn line" href="#how">How it works</a>
              </div>
              <p className="mono">Shop payouts are simulated.</p>
            </div>
          </WalletHero>

          <section className="band local">
            <Reveal><h2>Made for travellers. Spend like a local<Dot /></h2></Reveal>
            <Reveal className="bits">
              <article data-bit="scan">
                <div><h3>The QR already on the counter</h3><p>Thai shops print one PromptPay code and everybody pays it. Soi reads the same code.</p></div>
                <div className="bit-qr" aria-hidden><Qr text="Soi demo" label="" quiet={2} /><i className="finder-corners" /><i className="scan-line" /></div>
              </article>
              <article data-bit="token">
                <div className="bit-coins" aria-hidden>{["ETH", "DAI", "USDT", "USDC"].map((t) => <TokenCoin key={t} id={t} />)}</div>
                <h3>Pay with what you hold</h3><p>Pick a token. It is swapped as you pay.</p>
              </article>
              <article data-bit="hold">
                <p className="bit-time" aria-hidden>2:00</p>
                <h3>A price that waits</h3><p>The rate is held for two minutes while you decide.</p>
              </article>
              <article data-bit="own">
                <Icon name="wallet" />
                <h3>Your wallet stays yours</h3><p>No account and no deposit with us. Soi asks before each payment.</p>
              </article>
              <article data-bit="back">
                <Icon name="rate" />
                <h3>A way back, every time</h3><p>If the shop is not paid, the contract lets you take your money back.</p>
              </article>
            </Reveal>
          </section>

          <section className="band how" id="how">
            <Reveal><h2>How it works<Dot /></h2></Reveal>
            <Reveal><HowTabs /></Reveal>
          </section>

          <section className="band any">
            <Reveal>
              <h2>Any token in. Baht on the bill<Dot /></h2>
              <p>You should not have to hold the right coin to buy a coffee. Try it with what is in your wallet.</p>
            </Reveal>
            <Reveal><PriceTry /></Reveal>
          </section>

          <section className="way" id="quick-pay">
            <Drift className="way-art" by={90}><Art src={cup} /></Drift>
            <Reveal>
              <h2>Pay like a local<Dot /></h2>
              <p>Point your camera at a PromptPay QR, see the price in baht and in your token, and confirm. If the price runs out while you order, you get a new one before anything is sent.</p>
              <p>In this demo the shop is not paid, and every receipt says so.</p>
              <Link className="btn ink" href="/scan">Scan to pay <Icon name="go" /></Link>
            </Reveal>
          </section>

          <section className="booking" id="protected-booking">
            <div className="booking-in">
              <Reveal>
                <h2>Book without the worry<Dot /></h2>
                <p>A cooking class, a temple tour, a scooter for the day. Your money is held in a contract until it happens, and the seller is paid after.</p>
                <Link className="btn paper" href="/bookings">Book with protection <Icon name="go" /></Link>
              </Reveal>
              <Drift className="booking-art" by={70}><Art src={lock} /></Drift>
              <Reveal className="booking-track">
                <Track steps={[
                  { title: "You book", note: "The contract holds the money, not the seller.", state: "done" },
                  { title: "It happens", note: "You release the payment, or it goes through 24 hours after the start.", state: "done" },
                  { title: "Or it does not", note: "Report it within those 24 hours. Independent Kleros jurors decide who gets the money. Reporting has a court fee in ETH, and you pay it even if you win.", state: "stopped" },
                ]} />
              </Reveal>
            </div>
          </section>

          <section className="band hosts">
            <Reveal><h2>Good for the other side, too<Dot /></h2></Reveal>
            <div className="hosts-two">
              <Reveal>
                <Drift by={36}><Art src={passes} /></Drift>
                <h3>Shops</h3>
                <p>Nothing new at the counter. The shop keeps its QR and is meant to receive ordinary baht, without touching a token.</p>
              </Reveal>
              <Reveal>
                <Drift by={36}><Art src={classArt} /></Drift>
                <h3>Hosts and guides</h3>
                <p>The money is already set aside before the day starts. If a guest reports a problem, the jurors hear the host as well.</p>
              </Reveal>
            </div>
          </section>

          <section className="band honest">
            <Reveal><h2>What works today<Dot /></h2><p>This was built for ETHChiangMai 2026. We would rather show you the edges than hide them.</p></Reveal>
            <Reveal className="honest-two">
              <Facts title="Working in the demo" icon="check" items={["Reading Thai QR codes from a camera or a picture", "Prices in baht and four tokens", "Every way a payment can stop, and how to get out of it", "Bookings, reports and all three rulings"]} />
              <Facts title="Simulated" icon="info" items={["The wallet and its balances", "Swaps, top ups and network fees", "Payouts to shops and sellers", "The jurors' decision, which you choose yourself"]} />
            </Reveal>
          </section>

          <section className="band questions" id="questions">
            <Reveal><h2>Questions<Dot /></h2></Reveal>
            <Reveal><Questions /></Reveal>
          </section>

          <section className="last">
            <Reveal><h2>Your first coffee is on the demo<Dot /></h2><Link className="btn paper" href="/wallet">Open your wallet <Icon name="out" /></Link></Reveal>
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
