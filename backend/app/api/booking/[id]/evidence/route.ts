import { z } from "zod";

import { addEvidence, apiBase, readEvidence } from "@/lib/booking";
import { getChain } from "@/lib/chain";
import { UNSAFE_TEXT, privateRoute, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getBookingStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

const Body = z.object({
  text: z.string().min(1).max(5000).refine((value) => !UNSAFE_TEXT.test(value)),
});

export const POST = route(async (req, { params }: Context) => {
  await rateLimit(getStore(), req, "evidence");
  const { id } = await params;
  const { text } = await readJson(req, Body, "NOT_ALLOWED");
  const deps = { chain: getChain(), store: getBookingStore(), now: unixNow };
  return Response.json(await addEvidence(deps, id, text, apiBase(req), {
    expiresAt: req.headers.get("X-Evidence-Expires-At"),
    signature: req.headers.get("X-Evidence-Signature"),
  }));
});

// Not in spec 3.3: the URI is opaque to clients, and jurors have to be able to open it.
export const GET = privateRoute(async (req, { params }: Context) => {
  await rateLimit(getStore(), req, "read");
  const { id } = await params;
  const hash = new URL(req.url).searchParams.get("e");
  return Response.json(await readEvidence(getBookingStore(), id, hash), {
    headers: { "X-Content-Type-Options": "nosniff" },
  });
});
