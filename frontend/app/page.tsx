import Link from "next/link";
import cup from "@/art/cup.webp";
import lock from "@/art/lock.webp";
import wallet from "@/art/wallet.webp";
import { Art, Dot, Icon, Logo } from "@/components/soi";

export default function Landing() {
  return (
    <div className="site">
      <header className="site-bar">
        <Link href="/" aria-label="Soi home page"><Logo /></Link>
        <nav aria-label="Main"><a href="#quick-pay">Quick Pay</a><a href="#protected-booking">Protected Booking</a><a href="#how">How it works</a></nav>
        <Link className="btn ink small" href="/wallet">Open demo <Icon name="out" /></Link>
      </header>
      <main>
        <section className="hero">
          <div className="hero-words">
            <h1>One wallet. Two&nbsp;ways to&nbsp;travel<Dot /></h1>
            <p>Scan a Thai QR or protect a booking with USDC.</p>
            <Link className="btn go" href="/wallet">Try the demo <Icon name="out" /></Link>
            <p className="mono">Shop payouts are simulated.</p>
          </div>
          <div className="stage"><Art src={wallet} first /></div>
        </section>
        <nav className="ways" aria-label="Two ways to travel">
          <Link href="/scan"><span>01</span>Scan to pay<Icon name="go" /></Link>
          <Link href="/bookings"><span>02</span>Book with protection<Icon name="go" /></Link>
        </nav>
        <section className="way" id="quick-pay">
          <Art src={cup} />
          <div>
            <h2>Pay like a local<Dot /></h2>
            <p>Thai shops take PromptPay QR codes. Point your camera at one, see the price in baht and in USDC, and confirm. The rate is held for two minutes while you decide.</p>
            <p>In this demo the shop is not paid, and every receipt says so.</p>
            <Link className="btn ink" href="/scan">Scan to pay <Icon name="go" /></Link>
          </div>
        </section>
        <section className="way flip" id="protected-booking">
          <Art src={lock} />
          <div>
            <h2>Book without the worry<Dot /></h2>
            <p>Your USDC is held in a contract until the class, tour or scooter turns up. If it does not, you have 24 hours to report it, and independent Kleros jurors decide who gets the money.</p>
            <p>Reporting a problem has a court fee in ETH. You pay it even if you win.</p>
            <Link className="btn ink" href="/bookings">Book with protection <Icon name="go" /></Link>
          </div>
        </section>
        <section className="how" id="how">
          <h2>How it works<Dot /></h2>
          <ol>
            <li><b>Top up</b><p>Add USDC, a digital dollar. It stays in your own wallet.</p></li>
            <li><b>Scan or book</b><p>Scan a QR in a shop, or pick a local experience.</p></li>
            <li><b>Check and confirm</b><p>See the full price first. Nothing moves until you confirm.</p></li>
          </ol>
        </section>
      </main>
      <footer className="site-foot"><Logo /><p>Made for ETHChiangMai 2026. This is a prototype, not a licensed payment service. No money reaches a shop.</p></footer>
    </div>
  );
}
