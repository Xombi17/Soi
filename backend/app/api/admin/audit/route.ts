import { createHash, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { readAuditEvents } from "@/lib/audit";
import { ApiException } from "@/lib/errors";
import { privateRoute } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

function keyMatches(sent: string, expected: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(sent), digest(expected));
}

/** Admin-only demo audit trail. Hidden (404) while AUDIT_ADMIN_KEY is unset. */
export const GET = privateRoute(async (req) => {
  // Before the key check, so guesses from one address are capped.
  await rateLimit(getStore(), req, "admin");
  const expected = process.env.AUDIT_ADMIN_KEY;
  if (!expected) throw new ApiException("TX_NOT_FOUND", "not found", 404);
  const sent = req.headers.get("x-audit-key") ?? "";
  if (!keyMatches(sent, expected)) throw new ApiException("NOT_ALLOWED", "invalid audit key", 403);

  const rawLimit = new URL(req.url).searchParams.get("limit") ?? undefined;
  const parsed = Query.safeParse({ limit: rawLimit });
  if (!parsed.success) throw new ApiException("NOT_ALLOWED", "limit must be between 1 and 200", 400);
  return Response.json({ events: await readAuditEvents(getStore(), parsed.data.limit ?? 50) });
});
