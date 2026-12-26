#!/usr/bin/env node
import { tryApiCredentials } from "../lib/bank/try-api.mjs";

const sandbox = "https://openapi-sandbox.kasikornbank.com";
const slip = { sendingBank: "014", transRef: "TESTREF001" };
let step = "sandbox configuration";

function authorization() {
  let { KBANK_CONSUMER_KEY: key, KBANK_CONSUMER_SECRET: secret } = process.env;
  if (!key && !secret) ({ consumerKey: key, consumerSecret: secret } = tryApiCredentials());
  if (!key || !secret) throw new Error();
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

async function request(label, url, options) {
  step = label;
  const res = await fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) });
  step += ` (HTTP ${res.status})`;
  if (!res.ok) throw new Error();
  return res.json();
}

try {
  console.log("SIMULATED: no money was sent");
  const base = process.env.KBANK_BASE_URL?.replace(/\/+$/, "") || sandbox;
  if (base !== sandbox) throw new Error();
  const token = await request("KBank OAuth", `${sandbox}/v2/oauth/token`, {
    method: "POST",
    headers: { Authorization: authorization(), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!token.access_token || token.status !== "approved") throw new Error();
  console.log(`${step} approved`);

  const result = await request("KBank slip verify", `${sandbox}/v1/verslip/kbank/verify`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token.access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      rqUID: crypto.randomUUID().replaceAll("-", ""),
      rqDt: new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 19) + "+07:00",
      data: slip,
    }),
  });
  if (result.statusCode !== "0000" || result.data?.amount !== 1 || result.data.paidLocalCurrency !== "764") {
    throw new Error();
  }
  console.log(`${step} ${result.statusCode} ${slip.transRef} ${result.data.amount.toFixed(2)} THB`);

  const api = process.env.API_URL?.replace(/\/+$/, "");
  if (api) {
    const health = await request("Backend health", `${api}/api/bank/health`);
    if (health.ok !== true || health.provider !== "kbank" || health.mode !== "sandbox") throw new Error();
    console.log(`${step} ok`);
    const check = await request("Backend slip verify", `${api}/api/bank/slip/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...slip, expectedThb: "1.00" }),
    });
    if (check.provider !== "kbank" || check.verified !== true || check.amountMatches !== true) throw new Error();
    console.log(`${step} verified, amount matches`);
  }
} catch {
  console.error(`Demo failed at ${step}`);
  process.exitCode = 1;
}
