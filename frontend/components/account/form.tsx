"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Bar, Dot, Icon, Note, Screen } from "@/components/soi";
import { logIn, logInWithGoogle, sendReset, signUp } from "@/lib/account/firebase";
import { looksSent, MIN_PASSWORD, problemFor, RESET_SENT, type Doing } from "@/lib/account/problem";
import { useUser } from "@/lib/account/session";
import { nextAfter } from "@/lib/verify";
import "./account.css";

export type Kind = "login" | "signup" | "reset";
const TITLES = { login: "Log in", signup: "Sign up", reset: "Forgot password" };

/** The frame every account screen shares. */
export const Shell = ({ title, heading, why, children }: { title: string; heading: string; why: ReactNode; children?: ReactNode }) => (
  <Screen className="split account">
    <Bar title={title} back="/" />
    <main>
      <section className="split-lead"><h1>{heading}<Dot /></h1><p className="ac-why">{why}</p></section>
      <section className="split-body">{children}</section>
    </main>
  </Screen>
);

/** One thing at a time: what is running, and what went wrong with it. */
export function useAttempt() {
  const [busy, setBusy] = useState<Doing>();
  const [problem, setProblem] = useState("");
  const attempt = async (doing: Doing, run: () => Promise<void>) => {
    if (busy) return;
    setBusy(doing);
    setProblem("");
    try {
      await run();
    } catch (error) {
      setProblem(problemFor(error, doing));
    }
    setBusy(undefined);
  };
  return { busy, problem, setProblem, attempt };
}

export const Problem = ({ children }: { children: string }) => <div role="alert">{children && <Note icon="alert" loud>{children}</Note>}</div>;
export const Spinner = () => <span className="spin" aria-hidden />;

export function AccountForm({ kind }: { kind: Kind }) {
  const next = nextAfter(useSearchParams().get("next"));
  const router = useRouter();
  const user = useUser();
  const { busy, problem, attempt } = useAttempt();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);

  // Logged in, here or in another tab: on to what comes next.
  useEffect(() => {
    if (user && kind !== "reset") router.replace(user.verified ? next : `/check-email?next=${next}`);
  }, [user, kind, next, router]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (kind === "login") void attempt("login", () => logIn(email.trim(), password));
    else if (kind === "signup") void attempt("signup", () => signUp(email.trim(), password));
    else void attempt("reset", async () => {
      await sendReset(email.trim()).catch((error) => { if (!looksSent(error)) throw error; });
      setSent(true);
    });
  };
  const other = (to: "login" | "signup") => `/${to}?next=${next}`;

  if (kind === "reset") {
    return (
      <Shell title={TITLES.reset} heading={TITLES.reset} why="We send a link that sets a new one.">
        {sent ? <p role="status">{RESET_SENT}</p> : (
          <form onSubmit={submit}>
            <Email value={email} onChange={setEmail} />
            <Problem>{problem}</Problem>
            <button className="btn go wide" disabled={!!busy} aria-busy={!!busy}>Send the link {busy ? <Spinner /> : <Icon name="go" />}</button>
          </form>
        )}
        <Link className="btn line wide" href="/login" transitionTypes={["back"]}>Back to log in</Link>
      </Shell>
    );
  }

  const signing = kind === "signup";
  return (
    <Shell title={TITLES[kind]} heading={signing ? "Make your account" : "Welcome back"} why={signing ? "One account for paying shops and booking." : "Log in to pay and book."}>
      <form onSubmit={submit}>
        <Email value={email} onChange={setEmail} />
        <label className="field">
          <span>Password</span>
          <input type="password" name="password" required minLength={signing ? MIN_PASSWORD : undefined} autoComplete={signing ? "new-password" : "current-password"}
            aria-describedby={signing ? "ac-rule" : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          {signing && <small id="ac-rule">At least {MIN_PASSWORD} characters.</small>}
        </label>
        {!signing && <Link className="ac-link" href="/reset">Forgot password</Link>}
        <Problem>{problem}</Problem>
        <button className="btn go wide" disabled={!!busy} aria-busy={busy === kind}>{signing ? "Sign up" : "Log in"} {busy === kind ? <Spinner /> : <Icon name="go" />}</button>
      </form>
      <button type="button" className="btn line wide" disabled={!!busy} aria-busy={busy === "google"} onClick={() => attempt("google", logInWithGoogle)}>
        Continue with Google{busy === "google" && <Spinner />}
      </button>
      <p className="ac-swap">{signing ? <>Have an account? <Link href={other("login")}>Log in</Link></> : <>New here? <Link href={other("signup")}>Make an account</Link></>}</p>
    </Shell>
  );
}

const Email = ({ value, onChange }: { value: string; onChange: (email: string) => void }) => (
  <label className="field">
    <span>Email</span>
    <input type="email" name="email" required autoComplete="email" inputMode="email" autoCapitalize="none" value={value} onChange={(e) => onChange(e.target.value)} />
  </label>
);
