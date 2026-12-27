#!/usr/bin/env node
// Runs inside the main-branch CI/CD deploy job, using the existing VERCEL_TOKEN secret.
// It prints environment variable *names* and actions only, never values.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const token = process.env.VERCEL_TOKEN;
const teamId = process.env.VERCEL_TEAM_ID || process.env.VERCEL_ORG_ID;
const projectId = process.env.VERCEL_BACKEND_PROJECT_ID;
const apiUrl = process.env.API_URL;
const auditKey = process.env.AUDIT_ADMIN_KEY || "";
if (!token || !teamId || !projectId || !apiUrl) {
  console.error("configure-vercel-env: missing VERCEL_TOKEN, VERCEL_TEAM_ID, VERCEL_BACKEND_PROJECT_ID or API_URL");
  process.exit(1);
}

const base = "https://api.vercel.com";
async function call(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      ...(body !== undefined && { "content-type": "application/json" }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
  if (!res.ok) {
    const message = typeof json?.error?.message === "string" ? json.error.message : `HTTP ${res.status}`;
    throw new Error(`${method} ${path.split("?")[0]} failed: ${message}`);
  }
  return json;
}

function query(params) {
  return new URLSearchParams({ teamId, ...params }).toString();
}

async function listEnv() {
  const envs = [];
  let until;
  for (let page = 0; page < 20; page++) {
    const qs = query(until === undefined ? {} : { until });
    const data = await call("GET", `/v10/projects/${encodeURIComponent(projectId)}/env?${qs}`);
    const batch = Array.isArray(data.envs) ? data.envs : [];
    envs.push(...batch);
    const next = data.pagination?.next;
    if (next === undefined || next === null || next === until || batch.length === 0) break;
    until = next;
  }
  return envs;
}

function targets(env) {
  return Array.isArray(env.target) ? env.target : env.target ? [env.target] : [];
}

function productionEnv(envs, key) {
  return envs.filter((env) => env.key === key && targets(env).includes("production"));
}

async function createEnv(key, value, type) {
  await call("POST", `/v10/projects/${encodeURIComponent(projectId)}/env?${query({})}`, {
    key,
    value,
    type,
    target: ["production"],
  });
}

async function updateEnv(env, value, type) {
  const keep = targets(env);
  await call("PATCH", `/v10/projects/${encodeURIComponent(projectId)}/env/${encodeURIComponent(env.id)}?${query({})}`, {
    value,
    type,
    target: keep.length ? keep : ["production"],
  });
}

async function ensureFixed(key, value, type = "plain") {
  const existing = productionEnv(envs, key);
  if (existing.length === 0) {
    await createEnv(key, value, type);
    console.log(`${key}: created for production`);
  } else {
    // Keep the existing variable's type so Vercel does not reject an unnecessary type change.
    await updateEnv(existing[0], value, existing[0].type || type);
    console.log(`${key}: updated for production`);
  }
}

async function ensureGenerated(key, makeValue, type = "encrypted") {
  const existing = productionEnv(envs, key);
  if (existing.length > 0) {
    console.log(`${key}: already present (left unchanged)`);
    return;
  }
  await createEnv(key, makeValue(), type);
  console.log(`${key}: created for production (generated; value not printed)`);
}

let envs = await listEnv();
console.log(`Vercel backend production env keys: ${[...new Set(envs.filter((e) => targets(e).includes("production")).map((e) => e.key))].sort().join(", ") || "(none)"}`);

// Public configuration. AUTH_REQUIRED is deliberately explicit so the demo cannot fall back to off.
await ensureFixed("AUTH_REQUIRED", "on");
await ensureFixed("PUBLIC_API_URL", apiUrl.replace(/\/+$/, ""));

// Quick Pay settles in tUSD: point the backend at the existing OP Sepolia tUSD treasury.
const addresses = JSON.parse(readFileSync(new URL("../shared/contracts/addresses.json", import.meta.url), "utf8"));
const opSepolia = addresses.optimismSepolia;
await ensureFixed("TREASURY_ADDRESS", opSepolia.contracts.PromptPayTreasury.address);
await ensureFixed("TREASURY_CHAIN_ID", String(opSepolia.chainId));

// Secrets that no human needs to read: create once and never rotate automatically.
await ensureGenerated("DATA_ENCRYPTION_KEY", () => randomBytes(32).toString("base64"));
await ensureGenerated("CRON_SECRET", () => randomBytes(32).toString("hex"));

// Admin audit key is optional for operation, but if the team put one in GitHub secrets, sync it.
if (auditKey) {
  await ensureFixed("AUDIT_ADMIN_KEY", auditKey, "encrypted");
} else if (productionEnv(envs, "AUDIT_ADMIN_KEY").length > 0) {
  console.log("AUDIT_ADMIN_KEY: already present (left unchanged)");
} else {
  console.log("AUDIT_ADMIN_KEY: not set (admin audit route stays hidden; set it in Vercel or as a GitHub Actions secret)");
}

for (const optional of ["BLOCKED_ADDRESSES", "BRIDGE_PAYOUTS_PAUSED", "KBANK_CONSUMER_KEY", "KBANK_CONSUMER_SECRET"]) {
  console.log(`${optional}: ${productionEnv(envs, optional).length > 0 ? "present" : "not set"}`);
}

// Refresh after updates so the next run in a rerun sees newly created keys.
envs = await listEnv();
console.log("Configuration complete. Deploying with the production environment.");
