import { z } from "zod";

import { cleanName, deleteAccount, readAccount, renameAccount } from "@/lib/account";
import { deleteUidActivity } from "@/lib/activity";
import { requireApp, signedIn } from "@/lib/auth";
import { privateRoute, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAccountStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const dynamic = "force-dynamic";

const Body = z.strictObject({
  name: z
    .string()
    .transform(cleanName)
    .refine((name) => name !== null),
});

async function caller(req: Request) {
  await rateLimit(getStore(), req, "me");
  await requireApp(req);
  const who = await signedIn(req);
  return { who, deps: { store: getAccountStore(), now: unixNow } };
}

export const GET = privateRoute(async (req) => {
  const { who, deps } = await caller(req);
  return Response.json(await readAccount(deps, who));
});

export const PATCH = privateRoute(async (req) => {
  const { who, deps } = await caller(req);
  const { name } = await readJson(req, Body, "INVALID_ACCOUNT");
  return Response.json(await renameAccount(deps, who, name));
});

export const DELETE = privateRoute(async (req) => {
  const { who, deps } = await caller(req);
  await deleteAccount(deps, who.uid);
  await deleteUidActivity(getStore(), who.uid).catch(() => {});
  return new Response(null, { status: 204 });
});
