import { z } from "zod";

import { apiBase, createBooking } from "@/lib/booking";
import { address, decimalString, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

// A line break in itemRef could forge a line of the terms, and bidi marks could reorder one.
const UNSAFE_IN_TERMS = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;

const minutes = (max: number) => z.number().int().min(1).max(max).optional();

const Body = z.object({
  itemRef: z
    .string()
    .min(1)
    .max(120)
    .refine((v) => !UNSAFE_IN_TERMS.test(v)),
  seller: address,
  amountUsdc: decimalString,
  serviceTime: z.number().int(),
  acceptMinutes: minutes(7 * 24 * 60),
  complaintMinutes: minutes(30 * 24 * 60),
});

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "booking");
  const input = await readJson(req, Body, "NOT_ALLOWED");
  const deps = { store: getBookingStore(), now: unixNow };
  return Response.json(await createBooking(deps, input, apiBase(req)));
});
