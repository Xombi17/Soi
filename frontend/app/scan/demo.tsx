"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { calm } from "@/components/motion";
import { decode, Scanner, type CameraProblem } from "@/components/scanner";
import { Bar, Icon, Screen, Stopped } from "@/components/soi";
import { baht, MAX_SATANG } from "@/lib/money";
import { useStore, type ReadResult } from "@/lib/store";

const PROBLEMS: Record<Exclude<ReadResult, "ok"> | CameraProblem | "no-code", [string, string]> = {
  unsupported: ["This QR is not supported", "It is not a Thai baht payment code. Nothing was sent. Try another one."],
  "not-listed": ["This shop is not in the demo", "Paying a real shop's QR would not reach them, so we stopped here. Use a test QR."],
  "too-much": [`Demo payments stop at ${baht(MAX_SATANG, true)} THB`, "Make a test QR with a smaller amount."],
  "no-code": ["No QR in that picture", "Crop closer to the code, or use a sharper picture."],
  denied: ["Your camera is blocked", "Allow it for this site in your browser settings, or use one of the options below."],
  missing: ["No camera found", "Upload a picture of the QR, or paste its text."],
};

export default function DemoScan() {
  const { read } = useStore();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const [live, setLive] = useState(true);
  const [problem, setProblem] = useState<keyof typeof PROBLEMS | null>(null);
  const [hit, setHit] = useState(false);
  const [busy, setBusy] = useState(false);
  // One good read per visit: the camera keeps looking while the corners answer.
  const taken = useRef(false);
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(leaving.current), []);

  const use = (text: string) => {
    if (taken.current) return;
    const r = read(text);
    if (r === "ok") {
      taken.current = true;
      setHit(true);
      if (calm()) router.push("/pay"); else leaving.current = setTimeout(() => router.push("/pay"), 250);
      return;
    }
    setProblem(r);
    setLive(false);
  };
  const upload = async (f?: File) => {
    if (!f) return;
    setProblem(null);
    setBusy(true);
    try {
      const img = await createImageBitmap(f);
      const text = await decode(img, img.width, img.height);
      img.close();
      if (text) use(text); else { setLive(false); setProblem("no-code"); }
    } catch { setLive(false); setProblem("no-code"); }
    finally { setBusy(false); }
  };
  const paste = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    sheet.current?.close();
    use(String(new FormData(e.currentTarget).get("text") ?? ""));
  };

  return (
    <Screen ground="ink" className="scan">
      <Bar title="Scan PromptPay" back="/wallet" here="scan" />
      <main>
        <h1 className="sr">Scan a PromptPay QR to pay in Thailand</h1>
        <div className="finder" data-live={live || undefined} data-hit={hit || undefined}>
          {live && <Scanner onRead={use} onProblem={(p) => { setProblem(p); setLive(false); }} />}
          <i className="finder-corners" aria-hidden />
          <div role="alert">{problem && <Stopped title={PROBLEMS[problem][0]} action={<button className="btn ink" onClick={() => { setProblem(null); setLive(true); }}>Try the camera again</button>}>{PROBLEMS[problem][1]}</Stopped>}</div>
        </div>
        <p className="scan-hint" data-off={!live || undefined}>Point at a PromptPay QR</p>
        <nav className="scan-ways" aria-label="Other ways to pay">
          <button disabled={busy} aria-busy={busy} onClick={() => file.current?.click()}><i aria-hidden>{busy ? <span className="spin" /> : <Icon name="picture" />}</i>Upload picture</button>
          <Link href="/test-qr"><i aria-hidden><Icon name="qr" /></i>Make test QR</Link>
          <button onClick={() => sheet.current?.showModal()}><i aria-hidden><Icon name="paste" /></i>Paste text</button>
        </nav>
      </main>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
      <dialog ref={sheet} className="sheet" aria-labelledby="paste">
        <form onSubmit={paste}>
          <h2 id="paste">Paste QR text</h2>
          <label className="field"><span>QR text</span><input name="text" autoComplete="off" required /></label>
          <button className="btn go">Read code</button>
          <button type="button" className="btn line" onClick={() => sheet.current?.close()}>Cancel</button>
        </form>
      </dialog>
    </Screen>
  );
}
