// The deployed contract recovers the signer from these exact bytes, so a change of typed data must
// show here. A file of its own because it fixes the random ids.
import { afterEach, expect, it, vi } from "vitest";

import { createMockChain } from "@/lib/chain/mock";
import { createQuote } from "@/lib/quote";
import { createMemoryStore } from "@/lib/store/memory";

import { DEMO_PROXY, qrPayload } from "./qr-payload";

vi.mock("node:crypto", async (importOriginal) => {
  let calls = 0;
  return {
    ...(await importOriginal<typeof import("node:crypto")>()),
    // The order id, then the salt.
    randomBytes: (size: number) => Buffer.alloc(size, ++calls),
  };
});

// A publicly known key, never funded by us.
const KEY = `0x${"00".repeat(31)}01`;

afterEach(() => {
  vi.unstubAllEnvs();
});

it("signs a fixed quote to the same bytes as before @ethcm/contracts", async () => {
  vi.stubEnv("ALLOWED_QR_OR_WALLETS", DEMO_PROXY);
  vi.stubEnv("QUOTE_SIGNER_KEY", KEY);
  const now = () => 1_800_000_000;
  const mock = createMockChain();
  const chain = {
    mode: mock.mode,
    booking: mock.booking,
    treasury: {
      ...mock.treasury,
      chainId: 11155420,
      contract: "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0" as const,
    },
  };

  const res = await createQuote(
    {
      chain,
      store: createMemoryStore({ now }),
      rate: async () => ({ thbPerUsdc: "33.80", source: "coinbase", spreadBps: 40 }),
      now,
    },
    {
      qrPayload: qrPayload(),
      thbAmount: "20",
      payer: "0x000000000000000000000000000000000000dEaD",
    },
  );

  expect(res.quote.orderId).toBe(`0x${"01".repeat(32)}`);
  expect(res.quote.tokenAmount).toBe("594083");
  expect(res.signature).toBe(
    "0x2d475a162be69b6ed542772967e036680c2dbcf9f678ec5db78406f8df6dce9c4e12e7a8901520caf638070bc6e05fc1eb8162791acb5d628dab76b9196baf4a1c",
  );
});
