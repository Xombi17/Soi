"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Intro } from "@/components/intro";
import { Stairs } from "@/components/light";
import { decode, Scanner, type CameraProblem } from "@/components/scanner";
import { baht, MAX_SATANG } from "@/lib/money";
import { useStore, type ReadResult } from "@/lib/store";

const PROBLEMS: Record<Exclude<ReadResult, "ok"> | CameraProblem | "no-code", [string, string]> = {
  unsupported: ["This QR is not supported", "It is not a Thai baht payment code. Nothing was sent. Try another one."],
  "not-listed": ["This shop is not in the demo", "Paying a real shop's QR would not reach them, so we stopped here. Use a test QR."],
  "too-much": [`Demo payments stop at ${baht(MAX_SATANG, true)} THB`, "Make a test QR with a smaller amount."],
  "no-code": ["No QR in that picture", "Crop closer to the code, or use a sharper picture."],
  denied: ["Your camera is blocked", "Allow it for this site in your browser settings, or upload a picture."],
  missing: ["No camera found", "Upload a picture of the QR, or paste its text."],
};

export default function Scan() {
  const { read } = useStore();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [live, setLive] = useState(false);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);

  const use = (text: string) => {
    const r = read(text);
    if (r === "ok") return router.push("/pay");
    setProblem(r);
    setLive(false);
  };
  const upload = async (f?: File) => {
    if (!f) return;
    setProblem(null);
    try {
      const img = await createImageBitmap(f);
      const text = await decode(img, img.width, img.height);
      img.close();
      if (text) use(text); else setProblem("no-code");
    } catch { setProblem("no-code"); }
  };
  const paste = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    sheet.current?.close();
    use(String(new FormData(e.currentTarget).get("text") ?? ""));
  };

  return (
    <main className="scan" data-live={live || undefined}>
      {live ? (
        <>
          <Scanner onRead={use} onProblem={(p) => { setProblem(p); setLive(false); }} />
          <button className="btn line scan-close" onClick={() => setLive(false)}>Close camera</button>
        </>
      ) : (
        <>
          <Stairs side="left" /><Stairs side="right" />
          <section className="hero">
            <h1>Scan a Thai <span>QR <svg viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden><path fillRule="evenodd" d="M0 0h7v7H0zM1 1v5h5V1zM2 2h3v3H2z" fill="currentColor" /></svg></span> pay with USDC</h1>
            <p>You see the price in baht and pay from your own wallet.</p>
            <div className="hero-act">
              <button className="btn go" onClick={() => { setProblem(null); setLive(true); }}>{problem === "denied" || problem === "missing" ? "Try the camera again" : "Open camera"}</button>
              <p className="rate"><b>1 USDC = 32.40 THB</b> Demo rate</p>
            </div>
            <div role="alert">{problem && <div className="stopped"><h2>{PROBLEMS[problem][0]}</h2><p>{PROBLEMS[problem][1]}</p></div>}</div>
          </section>
          <nav className="cards" aria-label="Other ways to pay">
            <button className="card" onClick={() => file.current?.click()}>
              <svg viewBox="0 0 8 8" aria-hidden shapeRendering="crispEdges"><path fillRule="evenodd" d="M0 0h8v8H0zM1 1v6h6V1zM5 2h1v1H5zM2 4h1v1h1V4h1v1h1v1H2z" /></svg>
              <span><b>Upload a picture</b>Read a QR you already saved.</span>
            </button>
            <div className="slot-card">
              <Link className="card" href="/test-qr">
                <svg viewBox="0 0 8 8" aria-hidden shapeRendering="crispEdges"><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 4h2v1H6zM5 5h1v2H5zM7 6h1v2H7zM4 7h1v1H4z" /></svg>
                <span><b>Make a test QR</b>No shop nearby? Start here.</span>
              </Link>
            </div>
            <button className="card" onClick={() => sheet.current?.showModal()}>
              <svg viewBox="0 0 8 8" aria-hidden shapeRendering="crispEdges"><path d="M0 0h8v2H0zM0 3h6v2H0zM0 6h4v2H0z" /></svg>
              <span><b>Paste QR text</b>If you copied the code itself.</span>
            </button>
          </nav>
        </>
      )}
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      <dialog ref={sheet} className="sheet" aria-labelledby="paste">
        <form onSubmit={paste}>
          <h2 id="paste">Paste QR text</h2>
          <label className="field"><span>QR text</span><input name="text" autoComplete="off" required /></label>
          <button className="btn go">Read code</button>
          <button type="button" className="btn line" onClick={() => sheet.current?.close()}>Cancel</button>
        </form>
      </dialog>
      <Intro />
    </main>
  );
}
