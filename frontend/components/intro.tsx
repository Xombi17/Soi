"use client";
import { useEffect, useRef, useState } from "react";

const KEY = "payfi-intro-seen";

export function Intro() {
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { try { setShow(!localStorage.getItem(KEY)); } catch { /* storage blocked: skip the intro */ } }, []);
  useEffect(() => { if (show) ref.current?.showModal(); }, [show]);
  if (!show) return null;
  const done = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } setShow(false); };
  return (
    <dialog ref={ref} className="intro" onClose={done} aria-label="How it works">
      <ol>
        <li>
          <h2>Top up with USDC</h2><p>A digital dollar, held in your own wallet.</p>
          <svg viewBox="0 0 100 100" aria-hidden><path d="M8 0v72a20 20 0 0 0 20 20h44a20 20 0 0 0 20-20V0" fill="none" stroke="currentColor" strokeWidth="8" /><path className="pour" d="M12 46h76v26a16 16 0 0 1-16 16H28a16 16 0 0 1-16-16z" fill="var(--go)" /></svg>
        </li>
        <li>
          <h2>Scan the QR</h2><p>Use your camera or a saved picture.</p>
          <svg viewBox="0 0 7 7" aria-hidden shapeRendering="crispEdges"><path fillRule="evenodd" d="M0 0h7v7H0zM1 1v5h5V1z" fill="currentColor" /><path d="M2 2h3v3H2z" fill="var(--go)" /></svg>
        </li>
        <li>
          <h2>Pay in baht</h2><p>Check the price first. In this demo, the shop payout is simulated.</p>
          <span className="intro-baht" aria-hidden>฿</span>
        </li>
      </ol>
      <button type="button" className="btn ink" onClick={done} autoFocus>Start</button>
    </dialog>
  );
}
