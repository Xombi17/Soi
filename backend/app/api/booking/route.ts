import { z } from "zod";

import { apiBase, createBooking } from "@/lib/booking";
import { requireApprovedCustomer } from "@/lib/compliance";
import { address, decimalString, readJson, route, UNSAFE_TEXT } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const minutes = (max: number) => z.number().int().min(1).max(max).optional();

const Body = z.object({
  itemRef: z
    .string()
    .min(1)
    .max(120)
    .refine((v) => !UNSAFE_TEXT.test(v)),
  seller: address,
  amountUsdc: decimalString,
  serviceTime: z.number().int(),
  acceptMinutes: minutes(7 * 24 * 60),
  complaintMinutes: minutes(30 * 24 * 60),
});

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "booking");
  const account = await requireApprovedCustomer(req);
  if (account) await rateLimitAccount(getStore(), account.uid, "booking");
  const input = await readJson(req, Body, "NOT_ALLOWED");
  const deps = { store: getBookingStore(), now: unixNow };
  return Response.json(await createBooking(deps, input, apiBase(req)));
});
