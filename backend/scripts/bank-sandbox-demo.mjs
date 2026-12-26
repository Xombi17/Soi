#!/usr/bin/env node
// Live proof of the KBank OpenAPI sandbox integration: OAuth2 client credentials plus slip
// verification, using KBank's published Try API sandbox credentials (no money moves).
//
//   node backend/scripts/bank-sandbox-demo.mjs
//
// Optional: API_URL=http://localhost:3001 also calls the backend's /api/bank/health and
// /api/bank/slip/verify routes (start the server with BANK_MODE=sandbox BANK_PROVIDER=kbank).

const KBANK = process.env.KBANK_BASE_URL || "https://openapi-sandbox.kasikornbank.com";
// Published by KBank on its API portal's "Try API" page for sandbox testing.
const KEY = process.env.KBANK_CONSUMER_KEY || "a2FzaWtvcm5iYW5rdXNlcg==";
const SECRET = process.env.KBANK_CONSUMER_SECRET || "a2FzaWtvcm5iYW5rcGFzc3dvcmQ=";
const TRANS_REF = process.env.BANK_TRANS_REF || "TESTREF001";
const SENDING_BANK = process.env.BANK_SENDING_BANK || "014";

function bangkokIso(date) {
  return `${new Date(date.getTime() + 7 * 3600_000).toISOString().slice(0, 19)}+07:00`;
}

async function main() {
  console.log("KBank OpenAPI sandbox demo (no money moves)");
  console.log(`base: ${KBANK}`);

  const basic = Buffer.from(`${KEY}:${SECRET}`).toString("base64");
  const tokenRes = await fetch(`${KBANK}/v2/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    console.error(`token request failed: HTTP ${tokenRes.status}`);
    process.exit(1);
  }
  console.log(
    `oauth: ok, token_type=${tokenJson.token_type}, expires_in=${tokenJson.expires_in}s, status=${tokenJson.status}`,
  );

  const verifyRes = await fetch(`${KBANK}/v1/verslip/kbank/verify`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokenJson.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      rqUID: crypto.randomUUID().replace(/-/g, ""),
      rqDt: bangkokIso(new Date()),
      data: { sendingBank: SENDING_BANK, transRef: TRANS_REF },
    }),
  });
  const verifyJson = await verifyRes.json();
  console.log(`slip verify: HTTP ${verifyRes.status}, statusCode=${verifyJson.statusCode}`);
  if (verifyJson.data) {
    const d = verifyJson.data;
    console.log(
      `slip: transRef=${d.transRef} sendingBank=${d.sendingBank} amount=${d.amount} ${d.paidLocalCurrency} date=${d.transDate} ${d.transTime}`,
    );
    console.log(`slip sender: ${d.sender?.name}; receiver: ${d.receiver?.name}`);
  }
  console.log("SIMULATED: sandbox data only, no money was sent");

  const api = process.env.API_URL?.replace(/\/+$/, "");
  if (!api) {
    console.log("API_URL not set; skipped the backend route checks");
    return;
  }

  const healthRes = await fetch(`${api}/api/bank/health`);
  console.log(`backend /api/bank/health: HTTP ${healthRes.status} ${JSON.stringify(await healthRes.json())}`);

  const routeRes = await fetch(`${api}/api/bank/slip/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ transRef: TRANS_REF, sendingBank: SENDING_BANK, expectedThb: "1.00" }),
  });
  console.log(`backend /api/bank/slip/verify: HTTP ${routeRes.status} ${JSON.stringify(await routeRes.json())}`);
}

main().catch((e) => {
  console.error(`bank sandbox demo failed: ${e?.message ?? e}`);
  process.exit(1);
});
