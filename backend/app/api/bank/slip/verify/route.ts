import { z } from "zod";

import { getBankRail } from "@/lib/bank";
import { ApiException } from "@/lib/errors";
import { decimalString, readJson, route } from "@/lib/http";
import { parseDecimal } from "@/lib/money";
import { rateLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Body = z.object({
  transRef: z
    .string()
    .min(6)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  sendingBank: z.string().regex(/^\d{3}$/),
  expectedThb: decimalString.optional(),
});

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "bank");
  const input = await readJson(req, Body, "NOT_ALLOWED");
  const expectedSatang =
    input.expectedThb === undefined ? undefined : parseDecimal(input.expectedThb, 2);
  if (expectedSatang === null) {
    throw new ApiException("NOT_ALLOWED", "invalid THB amount", 400);
  }
  const result = await getBankRail().verifySlip({
    transRef: input.transRef,
    sendingBank: input.sendingBank,
    expectedSatang,
  });
  return Response.json(result);
});
