import { errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey, type JWTVerifyOptions } from "jose";

import { ApiException, describeError } from "@/lib/errors";

class KeysUnavailable extends Error {}

/**
 * Verifies an RS256 token from Google. A bad token throws `refused`. Keys that cannot be fetched are
 * our failure and answer 503, so that they do not log anyone out.
 */
export async function verifyGoogleToken(
  token: string,
  keys: JWTVerifyGetKey,
  options: JWTVerifyOptions,
  { refused, unavailable }: { refused: () => ApiException; unavailable: string },
): Promise<JWTPayload> {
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

  try {
    return (await jwtVerify(token, getKey, { ...options, algorithms: ["RS256"] })).payload;
  } catch (e) {
    if (e instanceof KeysUnavailable) {
      console.error(describeError(e));
      throw new ApiException("BUSY", unavailable, 503);
    }
    if (e instanceof errors.JOSEError) throw refused();
    throw e;
  }
}
