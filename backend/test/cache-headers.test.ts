import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getBooking } from "@/app/api/booking/[id]/route";
import { GET as getEvidence } from "@/app/api/booking/[id]/evidence/route";
import { GET as getSeller } from "@/app/api/booking/[id]/seller/route";
import { GET as getTerms } from "@/app/api/booking/[id]/terms/route";
import { GET as getOrder } from "@/app/api/order/[id]/route";
import { GET as getPayout } from "@/app/api/order/[id]/payout/route";

const globals = globalThis as Record<string, unknown>;
const ID = `0x${"ab".repeat(32)}`;
const context = { params: Promise.resolve({ id: ID }) };
let address = 0;

function req(query = "") {
  return new Request(`http://test/api${query}`, { headers: { "x-forwarded-for": `10.9.1.${++address}` } });
}

beforeEach(() => {
  for (const key of ["ethcmStore", "ethcmBookingStore", "ethcmAccountStore"]) delete globals[key];
  vi.stubEnv("CHAIN_MODE", "mock");
  vi.stubEnv("BOOKING_MODE", "mock");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sensitive GET responses are not cacheable", () => {
  it.each<[string, () => Promise<Response>]>([
    ["booking evidence", () => getEvidence(req(), context)],
    ["booking terms", () => getTerms(req(), context)],
    ["booking status", () => getBooking(req(), context)],
    ["seller answer", () => getSeller(req(), context)],
    ["order status", () => getOrder(req(), context)],
    ["order payout", () => getPayout(req(), context)],
  ])("%s sets Cache-Control: no-store (including errors)", async (_, call) => {
    const res = await call();
    expect(res.status).not.toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
});
