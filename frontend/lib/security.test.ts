import assert from "node:assert/strict";
import { test } from "node:test";

import { contentSecurityPolicy, isLocalHost, isSecureUrl, requireSecureUrl } from "./security.ts";

test("recognizes local hosts and secure URLs", () => {
  for (const host of ["localhost", "127.0.0.1", "::1", "[::1]", "LOCALHOST"]) assert.equal(isLocalHost(host), true);
  for (const host of ["example.com", "localhost.evil.com", "127.0.0.2"]) assert.equal(isLocalHost(host), false);

  assert.equal(isSecureUrl("https://api.example.com"), true);
  assert.equal(isSecureUrl("http://localhost:3001"), true);
  assert.equal(isSecureUrl("http://127.0.0.1:8545"), true);
  assert.equal(isSecureUrl("http://api.example.com"), false);
  assert.equal(isSecureUrl("http://localhost.evil.com"), false);
  assert.equal(isSecureUrl("javascript:alert(1)"), false);
  assert.equal(isSecureUrl("not a url"), false);
  assert.equal(isSecureUrl("http://localhost:3001", false), false);
});

test("requireSecureUrl rejects non-local http without echoing the value", () => {
  assert.equal(requireSecureUrl("API_URL", "https://api.example.com/path"), "https://api.example.com/path");
  assert.equal(requireSecureUrl("API_URL", "http://localhost:3001"), "http://localhost:3001");
  for (const bad of ["", "http://api.example.com/secret-key", "not a url"]) {
    assert.throws(() => requireSecureUrl("API_URL", bad), (error: Error) => {
      assert.match(error.message, /API_URL must be an https:\/\/ URL/);
      assert.equal(error.message.includes("secret-key"), false);
      return true;
    });
  }
});

test("CSP locks down non-script sources and allowlists expected services", () => {
  const csp = contentSecurityPolicy({
    NODE_ENV: "production",
    NEXT_PUBLIC_API_URL: "https://ethchiangmai-api.vercel.app",
    NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_URL: "https://rpc.example.test",
  });
  for (const part of [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "https://ethchiangmai-api.vercel.app",
    "https://rpc.example.test",
    "https://sepolia.optimism.io",
    "wss://*.walletconnect.com",
    "https://*.googleapis.com",
    "https://iris-api-sandbox.circle.com",
    "https://assets.labsapis.com",
  ]) {
    assert.ok(csp.includes(part), `missing CSP part: ${part}`);
  }
  assert.equal(csp.includes("'unsafe-eval'"), false);
  assert.match(contentSecurityPolicy({ NODE_ENV: "development" }), /script-src[^;]*'unsafe-eval'/);
  assert.equal(contentSecurityPolicy({ NEXT_PUBLIC_API_URL: "http://evil.example" }).includes("evil.example"), false);
});

test("CSP allows the Google login script and the MetaMask relay", () => {
  const directives = new Map(
    contentSecurityPolicy({ NODE_ENV: "production" })
      .split("; ")
      .map((directive) => {
        const [name, ...sources] = directive.split(" ");
        return [name, sources] as const;
      }),
  );
  assert.deepEqual(directives.get("script-src"), ["'self'", "'unsafe-inline'", "https://apis.google.com"]);
  assert.ok(directives.get("connect-src")?.includes("wss://mm-sdk-relay.api.cx.metamask.io"));
  assert.ok(directives.get("frame-src")?.includes("https://*.firebaseapp.com"));
});
