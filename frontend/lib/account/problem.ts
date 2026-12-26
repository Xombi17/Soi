/** Firebase's error codes as one sentence each. None may say whether an email address is registered. */
// What Firebase itself asks for.
export const MIN_PASSWORD = 6;

export const RESET_SENT = "If that address has an account, we sent a link.";

export type Doing = "signup" | "login" | "google" | "reset" | "resend" | "verify" | "delete";

const FAILED: Record<Doing, string> = {
  signup: "We could not create an account with those details. Log in, or reset your password.",
  login: "That email and password did not work.",
  google: "Google did not sign you in. Try again, or use email and password.",
  reset: "We could not send the link. Try again.",
  resend: "We could not send the email. Try again.",
  verify: "We could not check. Try again.",
  delete: "We could not delete your account. Try again.",
};

const codeOf = (error: unknown) => {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? code : "";
};

/** An empty string: the person closed the window themselves, so there is nothing to say. */
export function problemFor(error: unknown, doing: Doing): string {
  switch (codeOf(error)) {
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
    case "auth/user-cancelled":
      return "";
    case "auth/popup-blocked": return "Your browser blocked the Google window. Allow pop-ups for this site and try again.";
    case "auth/network-request-failed": return "No connection. Check it and try again.";
    case "auth/too-many-requests": return "Too many tries. Wait a few minutes and try again.";
    case "auth/invalid-email": return "That is not an email address.";
    case "auth/weak-password": return `Use at least ${MIN_PASSWORD} characters.`;
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return doing === "delete" ? "That password is not right." : FAILED[doing];
    case "auth/user-mismatch": return "That is a different Google account.";
    default: return FAILED[doing];
  }
}

/** For these, a reset looks sent: saying otherwise would tell whether the address is registered. */
export const looksSent = (error: unknown) => codeOf(error) === "auth/user-not-found";
