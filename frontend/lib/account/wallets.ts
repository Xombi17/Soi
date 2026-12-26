import type {
  ActivityResponse,
  ActivitySyncRequest,
  ActivitySyncResponse,
  Hex,
  LinkedWallet,
  LinkWalletRequest,
  WalletChallengeResponse,
} from "@ethcm/api";
import { request } from "../live/api.ts";

const TIMEOUT_MS = 15_000;

export async function readWallets(): Promise<LinkedWallet[]> {
  const body = await request<{ wallets: LinkedWallet[] }>("/api/me/wallets", undefined, TIMEOUT_MS);
  return body.wallets;
}

export const startWalletLink = (address: Hex) =>
  request<WalletChallengeResponse>("/api/me/wallets/challenge", { address }, TIMEOUT_MS);

export async function finishWalletLink(nonce: string, signature: Hex): Promise<LinkedWallet[]> {
  const body = await request<{ wallets: LinkedWallet[] }>(
    "/api/me/wallets",
    { nonce, signature } satisfies LinkWalletRequest,
    TIMEOUT_MS,
  );
  return body.wallets;
}

export async function unlinkWallet(address: Hex): Promise<LinkedWallet[]> {
  const body = await request<{ wallets: LinkedWallet[] }>(
    "/api/me/wallets",
    { address },
    TIMEOUT_MS,
    undefined,
    "json",
    "DELETE",
  );
  return body.wallets;
}

export function readActivityPage(cursor?: string | null, signal?: AbortSignal): Promise<ActivityResponse> {
  const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
  return request<ActivityResponse>(`/api/activity${query}`, undefined, TIMEOUT_MS, signal);
}

export function syncLocalActivity(body: ActivitySyncRequest): Promise<ActivitySyncResponse> {
  return request<ActivitySyncResponse>("/api/activity/sync", body, TIMEOUT_MS);
}

export function exportActivityCsv(): Promise<string> {
  return request<string>("/api/activity/export", undefined, 30_000, undefined, "text");
}
