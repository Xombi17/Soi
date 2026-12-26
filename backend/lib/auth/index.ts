import { createHash, timingSafeEqual } from "node:crypto";

import { agentKey, appCheck, authRequired, firebaseProjectId } from "@/lib/env";
import { ApiException } from "@/lib/errors";
import { unixNow } from "@/lib/time";

import { appNotVerified, verifyAppCheck } from "./app-check";
import { appCheckKeys, googleKeys } from "./keys";
import { type Identity, unauthenticated, verifyIdToken } from "./token";

const MAX_TOKEN = 4096;
const BEARER = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i;
const JWT = /^[\w-]+\.[\w-]+\.[\w-]+$/;

/** Who the request's Firebase ID token names. Says nothing about a verified email. */
export async function signedIn(req: Request): Promise<Identity> {
  const header = req.headers.get("authorization") ?? "";
  // Length first, so a huge header is not even matched.
  const token = header.length <= MAX_TOKEN + "Bearer ".length ? BEARER.exec(header)?.[1] : undefined;
  if (!token) throw unauthenticated();
  return verifyIdToken(token, {
    projectId: firebaseProjectId(),
    keys: googleKeys(),
    now: unixNow,
  });
}

const sha256 = (text: string) => createHash("sha256").update(text).digest();

function isAgent(req: Request): boolean {
  const sent = req.headers.get("x-agent-key");
  if (!sent) return false;
  const key = agentKey();
  // Hashed first: timingSafeEqual needs equal lengths, and the length is not to be learnt.
  return key !== undefined && timingSafeEqual(sha256(sent), sha256(key));
}

/** Refuses a request that does not come from our app. Our agent has no app and passes by its key. */
export async function requireApp(req: Request): Promise<void> {
  const config = appCheck();
  if (!config || isAgent(req)) return;
  const token = req.headers.get("x-firebase-appcheck") ?? "";
  if (token.length > MAX_TOKEN || !JWT.test(token)) throw appNotVerified();
  await verifyAppCheck(token, { ...config, keys: appCheckKeys(), now: unixNow });
}

/** For guarded routes. null when there is no account to hold to a limit: switch off, or our agent. */
export async function requireAccount(req: Request): Promise<Identity | null> {
  if (!authRequired() || isAgent(req)) return null;
  const account = await signedIn(req);
  if (!account.emailVerified) {
    throw new ApiException("EMAIL_NOT_VERIFIED", "verify your email first");
  }
  return account;
}
