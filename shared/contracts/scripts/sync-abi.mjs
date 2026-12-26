#!/usr/bin/env node
// Copy ABIs from Foundry build artifacts into shared/contracts/abi so they are never hand-edited.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const contractsRoot = resolve(here, "..");
const repoRoot = resolve(contractsRoot, "..", "..");
const checkOnly = process.argv.includes("--check");
const targets = ["PromptPayTreasury", "ProtectedBooking", "TestUSD", "EthToTusdSwap"];

let failed = false;

for (const name of targets) {
  const artifactPath = join(repoRoot, "blockchain", "out", `${name}.sol`, `${name}.json`);
  if (!existsSync(artifactPath)) {
    console.error(`Missing Foundry artifact for ${name}: ${artifactPath} (run forge build first)`);
    failed = true;
    continue;
  }
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8"));
  if (!Array.isArray(artifact.abi)) {
    console.error(`Artifact for ${name} has no ABI array`);
    failed = true;
    continue;
  }
  const outputPath = join(contractsRoot, "abi", `${name}.json`);
  const expected = JSON.stringify(artifact.abi, null, 2) + "\n";
  if (checkOnly) {
    if (!existsSync(outputPath) || readFileSync(outputPath, "utf8") !== expected) {
      console.error(`${name}.json is out of sync with blockchain/out; run npm run sync-abi`);
      failed = true;
    }
  } else {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, expected);
    console.log(`Wrote ${outputPath}`);
  }
}

if (failed) process.exit(1);
