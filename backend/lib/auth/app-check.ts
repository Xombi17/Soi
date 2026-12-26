import type { JWTVerifyGetKey } from "jose";

import { ApiException } from "@/lib/errors";

import { verifyGoogleToken } from "./jwt";

export const appNotVerified = () =>
  new ApiException("APP_NOT_VERIFIED", "this app could not be verified");

/** A Firebase App Check token says which app sent the request, not who is using it. */
export async function verifyAppCheck(
  token: string,
  {
    projectNumber,
    appIds,
    keys,
    now,
  }: { projectNumber: string; appIds: string[]; keys: JWTVerifyGetKey; now: () => number },
): Promise<void> {
  const { sub } = await verifyGoogleToken(
    token,
    keys,
    {
      typ: "JWT",
      issuer: `https://firebaseappcheck.googleapis.com/${projectNumber}`,
      audience: `projects/${projectNumber}`,
      requiredClaims: ["exp", "sub"],
      currentDate: new Date(now() * 1000),
    },
    { refused: appNotVerified, unavailable: "cannot check the app right now, try again" },
  );
  if (typeof sub !== "string" || !appIds.includes(sub)) throw appNotVerified();
}
