"use client";
import { useEffect, useRef } from "react";

export type CameraProblem = "denied" | "missing";

export async function decode(source: CanvasImageSource, w: number, h: number) {
  const { default: jsQR } = await import("jsqr");
  const s = Math.min(1, 1000 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * s);
  c.height = Math.round(h * s);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(source, 0, 0, c.width, c.height);
  return jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data ?? null;
}

export function Scanner({ onRead, onProblem }: { onRead: (text: string) => void; onProblem: (p: CameraProblem) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onRead, onProblem });
  useEffect(() => { cb.current = { onRead, onProblem }; });

  useEffect(() => {
    let stop = false, stream: MediaStream | undefined, timer: ReturnType<typeof setTimeout>;
    let last = "";
    const tick = async () => {
      const v = video.current;
      if (stop || !v) return;
      if (v.readyState >= 2 && v.videoWidth) {
        const text = await decode(v, v.videoWidth, v.videoHeight).catch(() => null);
        if (stop) return;
        if (text && text !== last) { last = text; cb.current.onRead(text); }
      }
      timer = setTimeout(tick, 150);
    };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });
        if (stop || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        tick();
      } catch (e) {
        if (!stop) cb.current.onProblem(e instanceof DOMException && e.name === "NotAllowedError" ? "denied" : "missing");
      }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  return (
    <div className="camera">
      <video ref={video} playsInline muted aria-label="Camera view" />
      <div className="camera-window" aria-hidden />
      <p className="camera-hint">Hold the QR inside the square</p>
    </div>
  );
}
