import assert from "node:assert/strict";
import test from "node:test";
import { installHelp, type InstallFacts } from "./install.ts";

const webkit = "AppleWebKit/605.1.15 (KHTML, like Gecko)";
const iphone = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${webkit} Version/18.0 Mobile/15E148 Safari/604.1`;
const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${webkit} Version/18.0 Safari/605.1.15`;
const android = "Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36";
const facts = (over: Partial<InstallFacts>): InstallFacts => ({ userAgent: iphone, platform: "iPhone", touchPoints: 5, standalone: false, prompt: false, ...over });

test("Safari on iPhone and iPad gets the steps", () => {
  assert.equal(installHelp(facts({})), "ios");
  assert.equal(installHelp(facts({ userAgent: mac, platform: "MacIntel" })), "ios");
});

test("a browser with its own dialog gets the button", () => {
  assert.equal(installHelp(facts({ userAgent: android, platform: "Linux armv8l", prompt: true })), "button");
});

test("nothing once installed, or where it cannot be done", () => {
  assert.equal(installHelp(facts({ standalone: true })), null);
  assert.equal(installHelp(facts({ standalone: true, prompt: true })), null);
  assert.equal(installHelp(facts({ userAgent: mac, platform: "MacIntel", touchPoints: 0 })), null);
  assert.equal(installHelp(facts({ userAgent: android, platform: "Linux armv8l" })), null);
  for (const userAgent of [
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${webkit} Mobile/15E148`,
    `${iphone} MetaMaskMobile`,
    `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${webkit} CriOS/140.0 Mobile/15E148 Safari/604.1`,
  ]) assert.equal(installHelp(facts({ userAgent })), null, userAgent);
});
