import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as postEvidence } from "@/app/api/booking/[id]/evidence/route";
import { POST as postBooking } from "@/app/api/booking/route";
import { POST as postPreview } from "@/app/api/quote/preview/route";
import { POST as postQuote } from "@/app/api/quote/route";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { createMemoryStore } from "@/lib/store/memory";

const request = (forwardedFor?: string, body = "{}") =>
  new Request("http://test/api", {
    method: "POST",
    headers: forwardedFor ? { "x-forwarded-for": forwardedFor } : {},
    body,
  });

function setup() {
  const clock = { t: 6000 };
  const now = () => clock.t;
  const store = createMemoryStore({ now });
  const hit = (address?: string, route: keyof typeof LIMITS = "booking") =>
    rateLimit(store, request(address), route, now);
  const fill = async (address?: string, route: keyof typeof LIMITS = "booking") => {
    for (let i = 0; i < LIMITS[route]; i++) await hit(address, route);
  };
  return { clock, store, hit, fill };
}

const refused = { code: "BUSY", status: 429 };

describe("rateLimit", () => {
  it.each([
    ["quote", 20],
    ["booking", 10],
    ["evidence", 10],
    ["me", 60],
  ] as const)("lets %s through %i times a minute, then answers 429", async (route, limit) => {
    const t = setup();
    for (let i = 0; i < limit; i++) await t.hit("1.1.1.1", route);
    await expect(t.hit("1.1.1.1", route)).rejects.toMatchObject(refused);
  });

  it("starts again in the next minute", async () => {
    const t = setup();
    await t.fill("1.1.1.1");
    t.clock.t += 59;
    await expect(t.hit("1.1.1.1")).rejects.toMatchObject(refused);
    t.clock.t += 1;
    await expect(t.hit("1.1.1.1")).resolves.toBeUndefined();
  });

  it("counts each address and each route on its own", async () => {
    const t = setup();
    await t.fill("1.1.1.1");
    await expect(t.hit("2.2.2.2")).resolves.toBeUndefined();
    await expect(t.hit("1.1.1.1", "evidence")).resolves.toBeUndefined();
  });

  it("goes by the first forwarded address only", async () => {
    const t = setup();
    await t.fill("1.1.1.1, 9.9.9.9");
    await expect(t.hit("1.1.1.1, 8.8.8.8")).rejects.toMatchObject(refused);
    await expect(t.hit("9.9.9.9")).resolves.toBeUndefined();
  });

  it("puts requests with no address in one bucket", async () => {
    const t = setup();
    await t.fill();
    await expect(t.hit("")).rejects.toMatchObject(refused);
    await expect(t.hit("1.1.1.1")).resolves.toBeUndefined();
  });

  it("keeps a hashed address, for two minutes", async () => {
    const t = setup();
    const set = vi.spyOn(t.store, "set");
    await t.hit("203.0.113.7");

    const [key, , options] = set.mock.calls[0]!;
    expect(key).toMatch(/^rate:booking:[0-9a-f]{64}$/);
    expect(options).toEqual({ nx: true, ex: 120 });
  });
});

describe("limited routes", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 6_000_000, toFake: ["Date"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const context = { params: Promise.resolve({ id: "nope" }) };

  it.each([
    ["quote", 20, (req: Request) => postQuote(req, undefined)],
    ["preview", 20, (req: Request) => postPreview(req, undefined)],
    ["booking", 10, (req: Request) => postBooking(req, undefined)],
    ["evidence", 10, (req: Request) => postEvidence(req, context)],
  ])("POST %s answers 429 BUSY after %i requests", async (_, limit, post) => {
    // The bodies are invalid on purpose: a refused request must not count for less.
    for (let i = 0; i < limit; i++) expect((await post(request("3.3.3.3"))).status).toBe(400);

    const res = await post(request("3.3.3.3"));
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: "BUSY" } });
  });
});
