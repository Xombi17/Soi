"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { calm } from "@/components/motion";
import { Bar, Dot, Icon, Note, Rows, Screen, Track, type Step } from "@/components/soi";
import { nextAfter, outcomeFor, saveOutcome, stayEnded, TRAVELLERS, useOutcome, type Entrance, type Outcome, type TravellerId } from "@/lib/verify";
import { Frame, Pick, Results } from "./photo";
import { inspect, passes, useObjectUrls, type Picked } from "./pictures";
import { Face, SelfieControls, useSelfie, type Shot } from "./selfie";

const [START, PASSPORT, STAY, SELFIE, ABOUT, CHECKING, RESULT] = [0, 1, 2, 3, 4, 5, 6];
const TITLES = ["Welcome to Soi", "Passport", "Your stay in Thailand", "Selfie", "About you", "Checking", ""];
const CHECKS = ["Face and passport", "Sanctions lists", "Risk review", "Digital-asset partner", "E-money partner"];
const JOBS = ["Student", "Software developer", "Teacher", "Designer", "Retired", "Something else"];
const USES = ["Paying shops on this trip", "Booking classes and rentals", "Both"];
const ONWARD: Record<Entrance, string> = { "/wallet": "Open your wallet", "/scan": "Scan a QR", "/test-qr": "Make a test QR", "/top-up": "Get test funds", "/bookings": "See experiences" };
/** How many of the checks pass before the line stops, and what it says there. */
const LINE: Record<Outcome, [number, string]> = { approved: [5, ""], pending: [4, "Still reviewing"], expired: [2, "Permission to stay has ended"], mismatch: [0, "Face does not match"] };
type Page = "passport" | "stay";
const EMPTY = { name: "", nation: "", job: JOBS[0], use: USES[0] };
// en-CA writes a date as YYYY-MM-DD, in the person's own time zone.
const today = () => new Date().toLocaleDateString("en-CA");

export function Check() {
  const next = nextAfter(useSearchParams().get("next"));
  const router = useRouter();
  // Until a check is stored the app sends people back here, so the way out is the website.
  const stored = useOutcome();
  const first = stored === null;
  const [step, setStep] = useState(START);
  const [choice, setChoice] = useState<TravellerId>("approved");
  // Everything about the person lives in these, in memory, until the result.
  const [pages, setPages] = useState<Partial<Record<Page, Picked>>>({});
  const [shot, setShot] = useState<Shot>();
  const [until, setUntil] = useState("");
  const [late, setLate] = useState(false);
  const [about, setAbout] = useState(EMPTY);
  const [result, setResult] = useState<{ outcome: Outcome; firstName: string }>({ outcome: "approved", firstName: "" });
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(0);
  // Set by anything the person does here, so that a stored outcome arriving late from the account cannot move them.
  const [fresh, setFresh] = useState(false);
  // Someone who comes back is shown how their check ended.
  const back = step === START && !fresh && stored ? stored : null;
  const view = back ? RESULT : step;
  const urls = useObjectUrls();
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Bumped whenever the step changes, so that a picture still being opened is thrown away.
  const visit = useRef(0);
  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const stop = () => { visit.current++; timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => stop, []);
  const after = (ms: number, f: () => void) => { timers.current.push(setTimeout(f, ms)); };
  const go = (to: number) => { stop(); setBusy(false); setLate(false); setFresh(true); moved.current = true; setStep(to); };
  // Before paint, so that the arrivals are measured from the top of the new step.
  useLayoutEffect(() => {
    if (!moved.current) return;
    scrollTo({ top: 0, behavior: "instant" });
    title.current?.focus({ preventScroll: true });
  }, [view]);

  const wipe = () => { urls.wipe(); setPages({}); setShot(undefined); setUntil(""); setAbout(EMPTY); };

  const choose = async (page: Page, file: File) => {
    stop();
    const mine = visit.current;
    urls.drop(pages[page]?.url);
    setPages((p) => ({ ...p, [page]: undefined }));
    setBusy(true);
    const picked = await inspect(urls.make(file));
    if (mine !== visit.current) return urls.drop(picked.url);
    setPages((p) => ({ ...p, [page]: picked }));
    if (calm()) setBusy(false); else after(1300, () => setBusy(false));
  };
  const clearPage = (page: Page) => { setLate(false); urls.drop(pages[page]?.url); setPages((p) => ({ ...p, [page]: undefined })); };

  const retake = () => { urls.drop(shot?.url); setShot(undefined); };
  const camera = useSelfie(shot, (blob, from) => { urls.drop(shot?.url); setShot({ url: urls.make(blob), from }); });
  const chooseSelfie = async (file: File) => {
    const mine = visit.current;
    const url = urls.make(file);
    const { opens } = await inspect(url);
    if (mine !== visit.current || !opens) { urls.drop(url); if (mine === visit.current) camera.setState("unreadable"); return; }
    camera.setState("idle");
    setShot({ url, from: "file" });
  };

  const finish = (outcome: Outcome) => {
    setResult({ outcome, firstName: about.name.trim().split(/\s+/)[0] });
    wipe();
    saveOutcome(outcome);
    go(RESULT);
  };
  const send = () => {
    const outcome = outcomeFor(choice, until, today());
    if (calm()) return finish(outcome);
    go(CHECKING);
    setAt(0);
    const n = LINE[outcome][0];
    for (let i = 1; i <= n; i++) after(i * 600, () => setAt(i));
    after(n * 600 + 1000, () => finish(outcome));
  };
  // The camera hook belongs to this component, so leaving the step has to switch it off by hand.
  const leave = (to: number) => { camera.setState("idle"); go(to); };
  const restart = () => { wipe(); go(START); };
  // Skipping from the start page stores a result, which must not show on the way out.
  const skip = () => { if (view === START) setFresh(true); wipe(); saveOutcome("approved"); router.push(next); };

  const { outcome, firstName } = back ? { outcome: back, firstName: "" } : result;
  const heading = view !== RESULT ? TITLES[view]
    : { approved: "Check done", pending: "Your check is still open", expired: "Your permission to stay has ended", mismatch: "The face did not match" }[outcome];
  const h1 = <h1 ref={title} tabIndex={-1}>{heading}<Dot /></h1>;
  const demo = (
    <details className="vf-demo">
      <summary>Demo controls</summary>
      <fieldset>
        <legend>What should happen</legend>
        {(Object.keys(TRAVELLERS) as TravellerId[]).map((t) => (
          <label key={t}><input type="radio" name="outcome" checked={choice === t} onChange={() => setChoice(t)} />{TRAVELLERS[t]}</label>
        ))}
      </fieldset>
      <button type="button" onClick={skip}>Skip the check</button>
    </details>
  );
  const simulated = <p className="vf-quiet">{outcome === "approved" ? "Demo check complete. " : ""}This is a simulation, so no real ID was verified.</p>;

  let lead, body;
  if (view === START) {
    lead = <>{h1}<p className="vf-why">Before a traveller can pay shops in Thailand, a licensed partner has to check who they are. You do this once.</p></>;
    body = <>
      <Rows rows={[["file", "Passport", ""], ["calendar", "Proof of your stay in Thailand", ""], ["picture", "A selfie", ""]]} />
      <p className="vf-quiet">Your photos stay on this device. They are never sent or saved, and are wiped when you finish.</p>
      <p className="vf-quiet">The check itself is simulated.</p>
      <div className="vf-act"><button type="button" className="btn go wide" onClick={() => go(PASSPORT)}>Start <Icon name="go" /></button></div>
      {demo}
    </>;
  } else if (view === PASSPORT || view === STAY) {
    const page: Page = step === PASSPORT ? "passport" : "stay";
    const picked = pages[page];
    const shown = !busy && picked;
    const good = shown && passes(picked);
    lead = <>{h1}<Frame kind={page} picked={picked} busy={busy} /></>;
    body = <>
      <p className="sr" role="status">{busy ? "Checking your picture" : good ? "The picture is good" : ""}</p>
      {!picked && !busy && <p className="vf-quiet">{page === "passport" ? "The page with your photo, flat and in good light." : "Your entry stamp or visa page."}</p>}
      {shown && <Results picked={picked} />}
      {good && page === "stay" && (
        <form id="vf-stay" className="vf-form" onSubmit={(e) => { e.preventDefault(); if (stayEnded(until, today())) setLate(true); else go(SELFIE); }}>
          <label className="field"><span>You may stay until</span><input type="date" required aria-invalid={late || undefined} value={until} onChange={(e) => { setLate(false); setUntil(e.target.value); }} /></label>
          {late && <div role="alert"><Note icon="alert" loud>That date has already passed. Check the year, for example 2027.</Note></div>}
        </form>
      )}
      {!picked && !busy ? (
        <div className="vf-act" key={`${page}-pick`}>
          <Pick main label="Take a photo" capture="environment" onFile={(f) => choose(page, f)} />
          <Pick label="Upload a photo" onFile={(f) => choose(page, f)} />
        </div>
      ) : busy ? <div className="vf-act"><button type="button" className="btn go wide" disabled>Checking</button></div>
        : good ? <>
          <div className="vf-act">
            {page === "stay" ? <button key="stay" className="btn go wide" form="vf-stay">Continue <Icon name="go" /></button>
              : <button key="passport" type="button" className="btn go wide" onClick={() => go(STAY)}>Continue <Icon name="go" /></button>}
          </div>
          <button type="button" className="btn line wide" onClick={() => clearPage(page)}>Use another photo</button>
        </> : <div className="vf-act"><button type="button" className="btn go wide" onClick={() => clearPage(page)}>Use another photo</button></div>}
    </>;
  } else if (view === SELFIE) {
    lead = <>{h1}<Face camera={camera} /></>;
    body = <SelfieControls camera={camera} onFile={chooseSelfie} onRetake={retake} onNext={() => leave(ABOUT)} />;
  } else if (view === ABOUT) {
    lead = <>{h1}<p className="vf-why">Kept in this page only, and wiped when you finish.</p></>;
    body = <>
      <form id="vf-about" className="vf-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label className="field"><span>Full name</span><input required pattern=".*\S.*" maxLength={80} autoComplete="name" value={about.name} onChange={(e) => setAbout({ ...about, name: e.target.value })} /></label>
        <label className="field"><span>Nationality</span><input required pattern=".*\S.*" maxLength={60} autoComplete="country-name" value={about.nation} onChange={(e) => setAbout({ ...about, nation: e.target.value })} /></label>
        <label className="field"><span>Occupation</span><select autoComplete="organization-title" value={about.job} onChange={(e) => setAbout({ ...about, job: e.target.value })}>{JOBS.map((o) => <option key={o}>{o}</option>)}</select></label>
        <label className="field"><span>What you will use Soi for</span><select autoComplete="off" value={about.use} onChange={(e) => setAbout({ ...about, use: e.target.value })}>{USES.map((o) => <option key={o}>{o}</option>)}</select></label>
      </form>
      <div className="vf-act"><button className="btn go wide" form="vf-about">Send for checking <Icon name="go" /></button></div>
    </>;
  } else if (view === CHECKING) {
    const made = outcomeFor(choice, until, today());
    const [n, why] = LINE[made];
    lead = <>{h1}<p className="vf-why">Nothing is sent anywhere. These steps are acted out.</p></>;
    body = <Track steps={CHECKS.map((name, i): Step => {
      const stuck = i === at && at === n && n < CHECKS.length;
      return {
        title: name,
        note: stuck ? `${why}. Simulated` : i === 0 && choice === "nochip" ? "Chip not read, a person compares instead. Simulated" : "Simulated",
        state: i < at ? "done" : i > at ? "next" : stuck && made !== "pending" ? "stopped" : "now",
      };
    })} />;
  } else {
    lead = <>
      {h1}
      {outcome === "approved" && (
        <div className="ticket vf-ticket">
          <p className="mono">Traveller</p>
          {firstName && <p className="ticket-word">{firstName}</p>}
          <p className="vf-checked">CHECKED</p>
        </div>
      )}
    </>;
    body = outcome === "approved" ? <>
      {choice === "nochip" && <Note>The chip was not read, so a person would compare a second document. Simulated.</Note>}
      {simulated}
      <div className="vf-act"><Link className="btn go wide" href={next}>{ONWARD[next]} <Icon name="go" /></Link></div>
      <button type="button" className="btn line wide" onClick={restart}>Do the check again</button>
    </> : <>
      <p className="vf-why">{{
        pending: "A partner would look again and tell you the answer. Until then, baht cannot be paid out.",
        expired: "Baht cannot be paid out after your stay ends. With a new entry or an extension you can run the check again.",
        mismatch: "The selfie did not look like the passport photo. You can try again in better light.",
      }[outcome]}</p>
      {simulated}
      <div className="vf-act">
        {outcome === "pending" ? <Link className="btn go wide" href="/wallet" transitionTypes={["back"]}>Go to wallet <Icon name="go" /></Link>
          : <button type="button" className="btn go wide" onClick={restart}>Try again</button>}
      </div>
      {outcome === "pending" ? <button type="button" className="btn line wide" onClick={restart}>Try again</button>
        : <Link className="btn line wide" href="/wallet" transitionTypes={["back"]}>Go to wallet</Link>}
      {demo}
    </>;
  }

  const inSteps = view >= PASSPORT && view <= ABOUT;
  return (
    <Screen className={`split verify vf-${view}`}>
      <Bar title="Traveller check" back={inSteps ? undefined : first ? "/" : "/wallet"} here="wallet" demo />
      <main>
        {inSteps && (
          <div className="vf-top">
            <button type="button" onClick={() => leave(step - 1)}><Icon name="back" />Back</button>
            <p><span className="sr">Step {step} of 4</span>{[1, 2, 3, 4].map((n) => <i key={n} data-on={n <= step || undefined} aria-hidden />)}</p>
          </div>
        )}
        <section key={`lead-${view}`} className="split-lead">{lead}</section>
        <section key={`body-${view}`} className="split-body">{body}</section>
      </main>
    </Screen>
  );
}
