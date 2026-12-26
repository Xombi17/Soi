import { z } from "zod";

import { requireAccount, requireApp, signedIn } from "@/lib/auth";
import { privateRoute, readJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { getAccountStore, getStore } from "@/lib/store";
import { unixNow } from "@/lib/time";
import { linkWallet, listLinkedWallets, unlinkWallet } from "@/lib/wallet-link";

export const dynamic = "force-dynamic";

const LinkBody = z.strictObject({
  nonce: z.string().regex(/^[0-9a-f]{32}$/),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});
const UnlinkBody = z.strictObject({
  address: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
});

async function caller(req: Request) {
  await rateLimit(getStore(), req, "me");
  await requireApp(req);
  return (await requireAccount(req)) ?? (await signedIn(req));
}

export const GET = privateRoute(async (req) => {
  const who = await caller(req);
  return Response.json({ wallets: await listLinkedWallets(getAccountStore(), who.uid) });
});

export const POST = privateRoute(async (req) => {
  const who = await caller(req);
  const body = await readJson(req, LinkBody, "INVALID_ACCOUNT");
  const wallets = await linkWallet({ store: getAccountStore(), now: unixNow }, who.uid, body);
  return Response.json({ wallets });
});

export const DELETE = privateRoute(async (req) => {
  const who = await caller(req);
  const { address } = await readJson(req, UnlinkBody, "INVALID_ACCOUNT");
  const wallets = await unlinkWallet({ store: getAccountStore(), now: unixNow }, who.uid, address);
  return Response.json({ wallets });
});
