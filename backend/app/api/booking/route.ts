import { z } from "zod";

import { auditRefusal, recordAuditEvent } from "@/lib/audit";
import { apiBase, createBooking } from "@/lib/booking";
import { requireApprovedCustomer } from "@/lib/compliance";
import { address, decimalString, readJson, route, UNSAFE_TEXT } from "@/lib/http";
import { rateLimit, rateLimitAccount } from "@/lib/rate-limit";
import { assertAddressAllowed } from "@/lib/screening";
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
  const store = getStore();
  await rateLimit(store, req, "booking");
  let uid: string | undefined;
  let seller: string | undefined;
  try {
    const account = await requireApprovedCustomer(req);
    uid = account?.uid;
    if (account) await rateLimitAccount(store, account.uid, "booking");
    const input = await readJson(req, Body, "NOT_ALLOWED");
    seller = input.seller;
    assertAddressAllowed(seller);
    const deps = { store: getBookingStore(), now: unixNow };
    const booking = await createBooking(deps, input, apiBase(req));
    await recordAuditEvent(store, {
      action: "booking",
      status: "allowed",
      ...(uid ? { uid } : {}),
      address: input.seller,
      amount: input.amountUsdc,
      asset: "USDC",
    });
    return Response.json(booking);
  } catch (error) {
    await auditRefusal(store, "booking", error, {
      ...(uid ? { uid } : {}),
      ...(seller ? { address: seller } : {}),
    });
    throw error;
  }
});
