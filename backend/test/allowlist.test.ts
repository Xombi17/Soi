import { afterEach, describe, expect, it, vi } from "vitest";

import { isAllowedProxy, isAllowedSeller } from "@/lib/allowlist";

const PROXY = "0066000000000";
const SELLER = "0x000000000000000000000000000000000000dEaD";

describe("allowlist", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([undefined, "", " , "])("allows nothing when the list is %j", (value) => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", value);
    expect(isAllowedProxy(PROXY)).toBe(false);
    expect(isAllowedProxy("")).toBe(false);
    expect(isAllowedSeller(SELLER)).toBe(false);
  });

  it("matches a proxy id exactly and a seller in any case", () => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", ` ${PROXY} , ${SELLER}`);
    expect(isAllowedProxy(PROXY)).toBe(true);
    expect(isAllowedSeller(SELLER.toLowerCase())).toBe(true);
    expect(isAllowedSeller(SELLER)).toBe(true);
  });

  it("misses anything else", () => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", `${PROXY},${SELLER}`);
    expect(isAllowedProxy("0066000000001")).toBe(false);
    expect(isAllowedProxy("66000000000")).toBe(false);
    expect(isAllowedSeller("0x000000000000000000000000000000000000bEEF")).toBe(false);
  });

  it("keeps sellers and proxy ids apart", () => {
    vi.stubEnv("ALLOWED_QR_OR_WALLETS", `${PROXY},${SELLER}`);
    expect(isAllowedProxy(SELLER)).toBe(false);
    expect(isAllowedSeller(PROXY)).toBe(false);
  });
});
