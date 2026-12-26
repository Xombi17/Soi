"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Note } from "@/components/soi";
import { confirmPerson, deleteLogin, logOut } from "@/lib/account/firebase";
import { deleteAccount } from "@/lib/account/record";
import { forget, useUser } from "@/lib/account/session";
import { getPayments, isFinished } from "@/lib/live/payments";
import { Problem, Spinner, useAttempt } from "./form";
import "./account.css";

/** A full load, so that nothing of this person's stays in memory for the next. */
function leaveFor(path: string) {
  try { sessionStorage.clear(); } catch {}
  location.assign(path);
}

/** Who is logged in, and the ways out. `onLeave` disconnects the wallet. */
export default function AccountMenu({ onLeave }: { onLeave?: () => void }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const { busy, attempt } = useAttempt();
  if (!user) return null;
  return (
    <section className="ac-menu" aria-label="Your account">
      <p className="ac-email">{user.email}</p>
      <div className="pair">
        <button type="button" className="btn line small" disabled={!!busy} onClick={() => attempt("login", async () => { onLeave?.(); await logOut(); leaveFor("/login"); })}>Log out</button>
        <button type="button" className="btn line small" onClick={() => setOpen(true)}>Delete account</button>
      </div>
      {open && <Delete uid={user.uid} password={user.password} onLeave={onLeave} onClose={() => setOpen(false)} />}
    </section>
  );
}

function Delete({ uid, password, onLeave, onClose }: { uid: string; password: boolean; onLeave?: () => void; onClose: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const { busy, problem, attempt } = useAttempt();
  const [typed, setTyped] = useState("");
  // Losing the record of a payment on its way would lose the way to refund it.
  const [open] = useState(() => getPayments().some((p) => !isFinished(p)));
  useEffect(() => { if (!sheet.current?.open) sheet.current?.showModal(); }, []);

  const go = (e: FormEvent) => {
    e.preventDefault();
    void attempt("delete", async () => {
      await confirmPerson(password ? typed : null);
      // Our record first: once the login is gone nothing can ask for it to be removed.
      await deleteAccount();
      await deleteLogin();
      onLeave?.();
      forget(uid);
      leaveFor("/");
    });
  };

  return (
    <dialog ref={sheet} className="sheet" aria-labelledby="ac-delete" onCancel={(e) => { e.preventDefault(); if (!busy) onClose(); }}>
      <h2 id="ac-delete">Delete your account?</h2>
      {open ? <Note loud>A payment is not finished. Finish or refund it first.</Note> : <>
        <p>This cannot be undone. Your login and your history on this device are removed. Records on the test network stay there.</p>
        <form onSubmit={go}>
          {password && <label className="field"><span>Your password</span><input type="password" required autoComplete="current-password" value={typed} onChange={(e) => setTyped(e.target.value)} /></label>}
          <Problem>{problem}</Problem>
          <button className="btn ink" disabled={!!busy} aria-busy={!!busy}>{password ? "Delete account" : "Confirm with Google and delete"}{busy && <Spinner />}</button>
        </form>
      </>}
      <button type="button" className="btn line" disabled={!!busy} onClick={onClose}>Cancel</button>
    </dialog>
  );
}
