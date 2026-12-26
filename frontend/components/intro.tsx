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
      <h1>Three steps to pay</h1>
      <ol>
        <li><i className="lip" aria-hidden /><i className="curtain" aria-hidden />
          <h2>Top up with USDC</h2><p>A digital dollar, held in your own wallet.</p>
        </li>
        <li><i className="lip" aria-hidden /><i className="curtain" aria-hidden />
          <h2>Scan the QR</h2><p>Use your camera or a saved picture.</p>
        </li>
        <li><i className="lip" aria-hidden /><i className="curtain" aria-hidden />
          <h2>Pay in baht</h2><p>Check the price first. In this demo, the shop payout is simulated.</p>
        </li>
      </ol>
      <button type="button" className="btn go" onClick={done} autoFocus>Start</button>
    </dialog>
  );
}
