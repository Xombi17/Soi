import { useEffect, useRef, useState } from "react";
import { Icon, Note } from "@/components/soi";
import { Pick } from "./photo";

export type Shot = { url: string; from: "camera" | "file" };
type State = "idle" | "opening" | "live" | "denied" | "missing" | "busy" | "unreadable";

const PROBLEMS: Partial<Record<State, string>> = {
  denied: "The camera is blocked. Allow it for this site in your browser settings, or upload a selfie.",
  missing: "No camera was found. You can upload a selfie instead.",
  busy: "The camera could not start. Close other apps that use it, or upload a selfie.",
  unreadable: "That file does not open as a picture. Try another one.",
};
const PROMPTS = [["Look straight ahead", 1600], ["Turn your head slowly", 1800], ["Look straight ahead and hold still", 1400]] as const;
const TICKS = Array.from({ length: 48 }, (_, i) => i);

export function useSelfie(shot: Shot | undefined, keep: (blob: Blob, from: Shot["from"]) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<State>("idle");
  const [prompt, setPrompt] = useState(0);
  const wanted = state === "opening" || state === "live";
  const save = useRef(keep);
  useEffect(() => { save.current = keep; });

  // The camera is on exactly as long as this effect: every way out of it stops every track.
  useEffect(() => {
    if (!wanted) return;
    let over = false, stream: MediaStream | undefined;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const off = () => { over = true; timers.forEach(clearTimeout); stream?.getTracks().forEach((t) => t.stop()); };
    const still = () => {
      const v = video.current!;
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      const ctx = canvas.getContext("2d")!;
      // Mirrored, as the person saw it.
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(v, 0, 0);
      canvas.toBlob((blob) => {
        canvas.width = canvas.height = 0;
        if (over) return;
        off();
        setState(blob ? "idle" : "busy");
        if (blob) save.current(blob, "camera");
      }, "image/jpeg", 0.9);
    };
    (async () => {
      try {
        const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
        if (over) return got.getTracks().forEach((t) => t.stop());
        stream = got;
        got.getVideoTracks()[0].onended = () => { off(); setState("busy"); };
        const v = video.current!;
        v.srcObject = got;
        await v.play();
        if (over) return;
        setState("live");
        setPrompt(0);
        let at = 0;
        PROMPTS.forEach(([, ms], i) => { at += ms; timers.push(setTimeout(i < PROMPTS.length - 1 ? () => setPrompt(i + 1) : still, at)); });
      } catch (e) {
        if (over) return;
        off();
        const name = e instanceof DOMException ? e.name : "";
        setState(name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotReadableError" || name === "AbortError" ? "busy" : "missing");
      }
    })();
    // A hidden page must not keep the camera.
    const hidden = () => { if (document.hidden) { off(); setState("idle"); } };
    document.addEventListener("visibilitychange", hidden);
    return () => { document.removeEventListener("visibilitychange", hidden); off(); };
    // `live` is the same camera as `opening`, so it must not restart it.
  }, [wanted]);

  const open = () => setState(navigator.mediaDevices ? "opening" : "missing");
  return { video, state, setState, open, prompt: PROMPTS[prompt][0], shot };
}

export function Face({ camera }: { camera: ReturnType<typeof useSelfie> }) {
  const { video, state, shot } = camera;
  return (
    <div className="vf-face" data-run={state === "live" || undefined} data-done={shot ? true : undefined}>
      <div>
        {shot ? <img src={shot.url} alt="Your selfie" />
          : state === "opening" || state === "live" ? <video ref={video} playsInline muted aria-label="Front camera, mirrored" />
          : <svg viewBox="0 0 96 96" aria-hidden><path d="M48 18a18 18 0 100 36 18 18 0 000-36zM18 84c4-18 16-24 30-24s26 6 30 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></svg>}
      </div>
      <svg className="vf-ring" viewBox="0 0 200 200" aria-hidden>
        {TICKS.map((i) => (
          <g key={i} transform={`rotate(${i * 7.5} 100 100)`}>
            <path d="M100 4v11" />
            <path className="vf-tick" style={{ animationDelay: `${i * 95}ms` }} d="M100 4v11" />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function SelfieControls({ camera, onFile, onRetake, onNext }: { camera: ReturnType<typeof useSelfie>; onFile: (file: File) => void; onRetake: () => void; onNext: () => void }) {
  const { state, shot, prompt, open } = camera;
  const problem = PROBLEMS[state];
  return (
    <>
      <p className="vf-prompt" role="status">{shot ? "Your selfie" : state === "live" ? prompt : state === "opening" ? "Opening the camera" : "Two short moves"}</p>
      <p className="vf-quiet">It stays on this device.</p>
      {problem && !shot && <div role="alert"><Note icon="alert" loud>{problem}</Note></div>}
      {shot ? <>
        <div className="vf-act"><button type="button" className="btn go wide" onClick={onNext}>Continue <Icon name="go" /></button></div>
        <button type="button" className="btn line wide" onClick={() => { onRetake(); if (shot.from === "camera") open(); }}>Retake</button>
      </> : <div className="vf-act">
        <button type="button" className="btn go wide" disabled={state === "opening" || state === "live"} onClick={open}>{problem ? "Try again" : state === "live" || state === "opening" ? "Camera on" : "Open camera"}</button>
        {problem && <Pick label="Upload a selfie" capture="user" onFile={onFile} />}
      </div>}
    </>
  );
}
