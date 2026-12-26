import { errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";

import { ApiException, describeError } from "@/lib/errors";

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

class KeysUnavailable extends Error {}

export async function verifyIdToken(
  token: string,
  { projectId, keys, now }: { projectId: string; keys: JWTVerifyGetKey; now: () => number },
): Promise<Identity> {
  // Told apart here: our failure to get Google's keys must not log anyone out.
  const getKey: JWTVerifyGetKey = async (header, jws) => {
    try {
      return await keys(header, jws);
    } catch (e) {
      const unknownKey =
        e instanceof errors.JWKSNoMatchingKey || e instanceof errors.JWKSMultipleMatchingKeys;
      if (unknownKey) throw e;
      throw new KeysUnavailable("could not get Google's signing keys", { cause: e });
    }
  };

  const time = now();
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, getKey, {
      algorithms: ["RS256"],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      requiredClaims: ["exp", "iat", "sub", "auth_time"],
      currentDate: new Date(time * 1000),
    }));
  } catch (e) {
    if (e instanceof KeysUnavailable) {
      console.error(describeError(e));
      throw new ApiException("BUSY", "cannot check the login right now, try again", 503);
    }
    if (e instanceof errors.JOSEError) throw unauthenticated();
    throw e;
  }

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
