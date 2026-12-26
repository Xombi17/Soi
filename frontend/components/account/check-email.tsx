"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/soi";
import { checkVerified, logOut, resendVerification } from "@/lib/account/firebase";
import { useUser } from "@/lib/account/session";
import { nextAfter } from "@/lib/verify";
import { Problem, Shell, Spinner, useAttempt } from "./form";

export function CheckEmail() {
  const next = nextAfter(useSearchParams().get("next"));
  const router = useRouter();
  const user = useUser();
  const { busy, problem, setProblem, attempt } = useAttempt();
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (user === null) router.replace(`/login?next=${next}`);
    else if (user?.verified) router.replace(next);
  }, [user, next, router]);

  return (
    <Shell title="Check your email" heading="Check your email" why={user?.email ? <>Follow the link we sent to <b className="ac-email">{user.email}</b>. Look in spam too.</> : "Follow the link we sent you. Look in spam too."}>
      <p role="status">{sent ? "Sent again." : ""}</p>
      <Problem>{problem}</Problem>
      <button type="button" className="btn go wide" disabled={!!busy || !user} aria-busy={busy === "verify"}
        onClick={() => attempt("verify", async () => { if (!(await checkVerified())) setProblem("Not verified yet. Follow the link in the email, then try again."); })}>
        I have verified {busy === "verify" ? <Spinner /> : <Icon name="go" />}
      </button>
      <button type="button" className="btn line wide" disabled={!!busy || !user} aria-busy={busy === "resend"}
        onClick={() => { setSent(false); void attempt("resend", async () => { await resendVerification(); setSent(true); }); }}>
        Send it again{busy === "resend" && <Spinner />}
      </button>
      <button type="button" className="ac-link" onClick={() => void logOut()}>Use another email</button>
    </Shell>
  );
}
