import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";

// The JWK form of the keys Firebase signs ID tokens with.
const ID_TOKEN_KEYS =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const APP_CHECK_KEYS = "https://firebaseappcheck.googleapis.com/v1/jwks";
const TIMEOUT_MS = 5000;

const sets = new Map<string, JWTVerifyGetKey>();

/** One set per address and process: it caches the keys and limits how often it asks again. */
function remote(url: string): JWTVerifyGetKey {
  let keys = sets.get(url);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(url), { timeoutDuration: TIMEOUT_MS });
    sets.set(url, keys);
  }
  return keys;
}

export const googleKeys = () => remote(ID_TOKEN_KEYS);
export const appCheckKeys = () => remote(APP_CHECK_KEYS);
