import type { JWTVerifyGetKey } from "jose";

import { ApiException } from "@/lib/errors";

import { verifyGoogleToken } from "./jwt";

const SKEW_S = 60;
const UID = /^[A-Za-z0-9_-]{1,128}$/;

export type Identity = {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  name: string | null;
};

/** One answer for every bad token, so it says nothing about which check failed. */
export const unauthenticated = () => new ApiException("UNAUTHENTICATED", "log in again");

export async function verifyIdToken(
  token: string,
  { projectId, keys, now }: { projectId: string; keys: JWTVerifyGetKey; now: () => number },
): Promise<Identity> {
  const time = now();
  const payload = await verifyGoogleToken(
    token,
    keys,
    {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
      currentDate: new Date(time * 1000),
    },
    { refused: unauthenticated, unavailable: "cannot check the login right now, try again" },
  );

  // Checked by hand: jose's clock tolerance would also stretch `exp`.
  const past = (value: unknown) => typeof value === "number" && value <= time + SKEW_S;
  const { sub, iat, auth_time, email, email_verified, name } = payload;
  if (!past(iat) || !past(auth_time) || typeof sub !== "string" || !UID.test(sub)) {
    throw unauthenticated();
  }
  return {
    uid: sub,
    email: typeof email === "string" ? email : null,
    emailVerified: email_verified === true,
    name: typeof name === "string" ? name : null,
  };
}
