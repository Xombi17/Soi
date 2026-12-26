import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getAudit } from "@/app/api/admin/audit/route";
import {
  AUDIT_KEY,
  AUDIT_MAX_EVENTS,
  auditReason,
  auditRefusal,
  readAuditEvents,
  recordAuditEvent,
} from "@/lib/audit";
import { ApiException } from "@/lib/errors";
import { getStore } from "@/lib/store";
import { createMemoryStore } from "@/lib/store/memory";

const ADMIN_KEY = "audit-admin-key-for-tests";
const globals = globalThis as { ethcmStore?: unknown };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("audit events", () => {
  it("records newest first and caps the list", async () => {
    const store = createMemoryStore({ now: () => 1000 });
    const first = await recordAuditEvent(store, { action: "quote", status: "allowed", uid: "u1" });
    expect(first).toMatchObject({ action: "quote", status: "allowed", uid: "u1" });
    expect(typeof first.id).toBe("string");
    expect(typeof first.at).toBe("number");

    for (let i = 0; i < AUDIT_MAX_EVENTS + 5; i++) {
      await recordAuditEvent(store, { action: "booking", status: "allowed", uid: `u-${i}` });
    }
    const all = await readAuditEvents(store, 1000);
    expect(all).toHaveLength(200); // read endpoint caps a single page at 200
    expect(all[0]?.uid).toBe(`u-${AUDIT_MAX_EVENTS + 4}`);
    const stored = await store.lrange<{ uid?: string }>(AUDIT_KEY, 0, -1);
    expect(stored).toHaveLength(AUDIT_MAX_EVENTS);
    expect(stored.at(-1)?.uid).toBe("u-5");
    expect(await readAuditEvents(store, 0)).toHaveLength(1);
    expect(await readAuditEvents(store, 3)).toHaveLength(3);
    expect(await readAuditEvents(store, -5)).toHaveLength(1);
  });

  it("never breaks the caller when the audit store fails", async () => {
    const store = createMemoryStore();
    const broken = { ...store, lpush: async () => { throw new Error("storage down"); } };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(recordAuditEvent(broken, { action: "quote", status: "allowed" })).resolves.toMatchObject({ action: "quote" });
    expect(warn).toHaveBeenCalledWith("could not record audit event");
  });

  it("classifies refusal reasons and ignores non-refusal errors", async () => {
    expect(auditReason(new ApiException("OVER_CAP", "daily bridge limit reached", 400))).toBe("limit");
    expect(auditReason(new ApiException("NOT_ALLOWED", "This address is on the demo block list", 403))).toBe("blocked_address");
    expect(auditReason(new ApiException("NOT_ALLOWED", "Complete the demo traveller check first", 403))).toBe("kyc");
    expect(auditReason(new ApiException("NOT_ALLOWED", "bridge payouts are paused", 403))).toBe("paused");
    expect(auditReason(new ApiException("CHAIN_ERROR", "rpc down", 502))).toBeUndefined();

    const store = createMemoryStore();
    await auditRefusal(store, "quote", new ApiException("OVER_CAP", "daily bridge limit reached", 400), { uid: "u1" });
    await auditRefusal(store, "quote", new ApiException("CHAIN_ERROR", "rpc down", 502), { uid: "u1" });
    const events = await readAuditEvents(store);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ action: "quote", status: "blocked", reason: "limit", uid: "u1" });
  });
});

describe("GET /api/admin/audit", () => {
  beforeEach(() => {
    delete globals.ethcmStore;
    vi.stubEnv("CHAIN_MODE", "mock");
    vi.stubEnv("BOOKING_MODE", "mock");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
  });

  function request(key?: string, query = "") {
    return new Request(`http://test/api/admin/audit${query}`, {
      headers: key ? { "x-audit-key": key } : {},
    });
  }

  it("is hidden while AUDIT_ADMIN_KEY is unset", async () => {
    vi.stubEnv("AUDIT_ADMIN_KEY", "");
    const res = await getAudit(request("anything"), undefined);
    expect(res.status).toBe(404);
  });

  it("rejects a missing or wrong key", async () => {
    vi.stubEnv("AUDIT_ADMIN_KEY", ADMIN_KEY);
    for (const key of [undefined, "", "wrong-key"]) {
      const res = await getAudit(request(key), undefined);
      expect(res.status).toBe(403);
      expect((await res.json()).error.code).toBe("NOT_ALLOWED");
    }
  });

  it("returns the newest events to the admin key and validates the limit", async () => {
    vi.stubEnv("AUDIT_ADMIN_KEY", ADMIN_KEY);
    const store = getStore();
    await recordAuditEvent(store, { action: "quote", status: "allowed", uid: "u1" });
    await recordAuditEvent(store, { action: "bridge_convert", status: "pending", uid: "u1" });

    const res = await getAudit(request(ADMIN_KEY), undefined);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(body.events).toHaveLength(2);
    expect(body.events[0].action).toBe("bridge_convert");
    expect(body.events[1].action).toBe("quote");

    const one = await (await getAudit(request(ADMIN_KEY, "?limit=1"), undefined)).json();
    expect(one.events).toHaveLength(1);
    expect(one.events[0].action).toBe("bridge_convert");

    for (const query of ["?limit=0", "?limit=201", "?limit=abc"]) {
      const bad = await getAudit(request(ADMIN_KEY, query), undefined);
      expect(bad.status).toBe(400);
    }
  });
});
