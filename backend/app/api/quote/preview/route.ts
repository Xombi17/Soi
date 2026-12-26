import { z } from "zod";

import { decimalString, readJson, route } from "@/lib/http";
import { previewQuote } from "@/lib/quote";
import { rateLimit } from "@/lib/rate-limit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Body = z.object({
  qrPayload: z.string().min(1),
  thbAmount: decimalString.optional(),
});

export const POST = route(async (req) => {
  await rateLimit(getStore(), req, "preview");
  const input = await readJson(req, Body, "BAD_QR");
  return Response.json(await previewQuote(input));
});
