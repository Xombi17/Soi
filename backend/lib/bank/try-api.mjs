import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";

export function tryApiCredentials() {
  const root = basename(process.cwd()) === "backend" ? ".." : ".";
  const brief = readFileSync(resolve(root, ".planning/workstreams/backend/BANK-SANDBOX-BRIEF.md"), "utf8");
  const consumerKey = brief.match(/`consumer_key`: `([A-Za-z0-9+/=]+)`/)?.[1];
  const consumerSecret = brief.match(/`consumer_secret`: `([A-Za-z0-9+/=]+)`/)?.[1];
  if (!consumerKey || !consumerSecret) throw new Error("Missing sandbox credentials");
  return { consumerKey, consumerSecret };
}
