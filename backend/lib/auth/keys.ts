import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";

// The JWK form of the keys Firebase signs ID tokens with.
const URL_OF_KEYS =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const TIMEOUT_MS = 5000;

let keys: JWTVerifyGetKey | undefined;

/** One set per process: it caches the keys and limits how often it asks again. */
export function googleKeys(): JWTVerifyGetKey {
  return (keys ??= createRemoteJWKSet(new URL(URL_OF_KEYS), { timeoutDuration: TIMEOUT_MS }));
}
