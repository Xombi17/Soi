// Real RS256 ID tokens from keys made in the test, in the shape Firebase issues.
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type CryptoKey } from "jose";

export const PROJECT = "test-project";
export const KID = "test-key";

export async function createSigner(now: () => number = () => Math.floor(Date.now() / 1000)) {
  const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
  const jwks = { keys: [{ ...(await exportJWK(publicKey)), kid: KID, alg: "RS256", use: "sig" }] };

  /** An `undefined` claim is left out of the token. */
  function sign(
    claims: Record<string, unknown> = {},
    { kid = KID, key = privateKey as CryptoKey | Uint8Array, alg = "RS256" } = {},
  ) {
    const time = now();
    const payload = {
      iss: `https://securetoken.google.com/${PROJECT}`,
      aud: PROJECT,
      sub: "uid-ana",
      iat: time - 10,
      auth_time: time - 10,
      exp: time + 3600,
      email: "ana@example.com",
      email_verified: true,
      ...claims,
    };
    return new SignJWT(JSON.parse(JSON.stringify(payload)))
      .setProtectedHeader({ alg, kid })
      .sign(key);
  }

  return { publicKey, jwks, keys: createLocalJWKSet(jwks), sign };
}
