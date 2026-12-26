import { z } from "zod";

import { apiBase, buildDispute } from "@/lib/booking";
import { getChain } from "@/lib/chain";
import { readJson, route } from "@/lib/http";
import { getBookingStore } from "@/lib/store";

export const dynamic = "force-dynamic";

const Body = z.object({ evidenceUri: z.string().min(1).max(2000) });

export const POST = route(async (req, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { evidenceUri } = await readJson(req, Body, "NOT_ALLOWED");
  const deps = { chain: getChain(), store: getBookingStore() };
  return Response.json(await buildDispute(deps, id, evidenceUri, apiBase(req)));
});
