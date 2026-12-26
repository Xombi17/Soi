import type { IncomingMessage } from "node:http";

import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import { afterEach, describe, expect, it, vi } from "vitest";

import config from "@/next.config";

const LOCAL = "http://localhost:3000";
const DEPLOYED = "https://ethchiangmai.vercel.app";
const LOOKALIKES = [
  "http://localhost:30001",
  "https://ethchiangmai.vercel.app.evil.com",
  "https://ethchiangmaiXvercel.app",
  "http://ethchiangmai.vercel.app",
  "https://evil.test/https://ethchiangmai.vercel.app",
  "null",
];

function rules(setting: string | undefined) {
  vi.stubEnv("FRONTEND_ORIGIN", setting);
  return config.headers!();
}

/** The headers the rules give a request, matched with Next's own `has` matcher. */
async function sentTo(origin: string | undefined, setting?: string) {
  const request = { headers: origin === undefined ? {} : { origin } } as IncomingMessage;
  const sent: Record<string, string> = {};
  for (const rule of await rules(setting)) {
    expect(rule.source).toBe("/api/:path*");
    if (rule.has && !matchHas(request, {}, rule.has)) continue;
    for (const { key, value } of rule.headers) sent[key] = value;
  }
  return sent;
}

const ALWAYS = {
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, content-type, x-evidence-expires-at, x-evidence-signature, x-firebase-appcheck",
  Vary: "Origin",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
};
const allowed = (origin: string) => ({ ...ALWAYS, "Access-Control-Allow-Origin": origin });

afterEach(() => vi.unstubAllEnvs());

it("does not name the framework", () => {
  expect(config.poweredByHeader).toBe(false);
});

describe("CORS headers", () => {
  const BOTH = `${DEPLOYED},${LOCAL}`;

  it.each([undefined, "", " , "])("allows only the local frontend with %j", async (setting) => {
    expect(await sentTo(LOCAL, setting)).toStrictEqual(allowed(LOCAL));
    expect(await sentTo(DEPLOYED, setting)).toStrictEqual(ALWAYS);
  });

  it.each([DEPLOYED, LOCAL])("sends %s its own origin back", async (origin) => {
    expect(await sentTo(origin, BOTH)).toStrictEqual(allowed(origin));
  });

  it("trims entries and drops empty ones and trailing slashes", async () => {
    const setting = ` ${DEPLOYED}/ ,, ${LOCAL}// ,`;
    expect(await sentTo(DEPLOYED, setting)).toStrictEqual(allowed(DEPLOYED));
    expect(await sentTo(LOCAL, setting)).toStrictEqual(allowed(LOCAL));
  });

  it.each([...LOOKALIKES, "*", undefined])("gives %s no allowed origin", async (origin) => {
    expect(await sentTo(origin, BOTH)).toStrictEqual(ALWAYS);
  });

  // A host that did not anchor the pattern itself must still match the whole value.
  it("anchors and escapes every pattern", async () => {
    const patterns = (await rules(BOTH)).flatMap((rule) => rule.has ?? []).map((h) => h.value!);
    expect(patterns).toHaveLength(2);
    for (const origin of LOOKALIKES) {
      for (const pattern of patterns) expect(new RegExp(pattern).test(origin)).toBe(false);
    }
  });

  it.each([
    "*",
    "https://*.vercel.app",
    "null",
    "ethchiangmai.vercel.app",
    "localhost:3000",
    "ftp://ethchiangmai.vercel.app",
    "https://ethchiangmai.vercel.app/app",
    "https://ethchiangmai.vercel.app?x=1",
    "https://user@ethchiangmai.vercel.app",
    "https://EthChiangMai.vercel.app",
    "https://ethchiangmai.vercel.app:443",
    "http://ethchiangmai.vercel.app",
    "http://localhost.evil.com",
  ])("fails the build on %j", async (entry) => {
    await expect(rules(`${LOCAL},${entry}`)).rejects.toThrow("FRONTEND_ORIGIN");
  });
});
