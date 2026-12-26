"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Intro } from "@/components/intro";
import { Qr } from "@/components/qr";
import { decode, Scanner, type CameraProblem } from "@/components/scanner";
import { baht, MAX_SATANG } from "@/lib/money";
import { testPayload } from "@/lib/qr";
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
  const [live, setLive] = useState(false);
  const [pasting, setPasting] = useState(false);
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
    use(String(new FormData(e.currentTarget).get("text") ?? ""));
  };

  return (
    <main className="scan" data-live={live || undefined}>
      {live ? (
        <Scanner onRead={use} onProblem={(p) => { setProblem(p); setLive(false); }} />
      ) : (
        <div className="scan-hero">
          <Qr className="scan-art" text={testPayload(15000n, "ok")} quiet={0} />
          <h1>Scan a QR to pay</h1>
        </div>
      )}
      <section className="scan-actions">
        <div role="alert">{problem && <div className="stopped"><h2>{PROBLEMS[problem][0]}</h2><p>{PROBLEMS[problem][1]}</p></div>}</div>
        {live
          ? <button className="btn line" onClick={() => setLive(false)}>Close camera</button>
          : <button className="btn go" onClick={() => { setProblem(null); setLive(true); }}>{problem === "denied" || problem === "missing" ? "Try the camera again" : "Open camera"}</button>}
        <div className="pair">
          <button className="btn line" onClick={() => file.current?.click()}>Upload picture</button>
          <button className="btn line" aria-expanded={pasting} onClick={() => setPasting(!pasting)}>Paste text</button>
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
        {pasting && (
          <form className="paste" onSubmit={paste}>
            <label htmlFor="text">QR text</label>
            <input id="text" name="text" autoComplete="off" autoFocus required />
            <button className="btn ink">Read</button>
          </form>
        )}
        <p className="scan-test">No QR nearby? <Link href="/test-qr">Make a test QR</Link></p>
      </section>
      <Intro />
    </main>
  );
}
