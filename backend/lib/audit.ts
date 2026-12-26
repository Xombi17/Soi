import { randomUUID } from "node:crypto";

import { ApiException } from "@/lib/errors";
import type { Store } from "@/lib/store";
import { unixNow } from "@/lib/time";

export const AUDIT_KEY = "audit:events";
export const AUDIT_MAX_EVENTS = 500;

export type AuditAction = "quote" | "booking" | "bridge_quote" | "bridge_convert" | "payout";
export type AuditStatus = "allowed" | "blocked" | "pending" | "paid" | "error";
export type AuditReason = "blocked_address" | "limit" | "kyc" | "paused" | "error";

export type AuditEvent = {
  id: string;
  at: number;
  uid?: string;
  action: AuditAction;
  status: AuditStatus;
  address?: string;
  amount?: string;
  asset?: "ETH" | "USDC" | "tUSD";
  sourceTxHash?: string;
  payoutTxHash?: string;
  note?: string;
  reason?: AuditReason;
  simulatedCheck?: boolean;
};

export type AuditInput = Omit<AuditEvent, "id" | "at">;

/**
 * Records one audit event for the testnet demo. Best effort: an audit outage must never break a
 * payment or bridge payout. No secrets, emails, QR payloads, photos, or IP addresses go here.
 */
export async function recordAuditEvent(store: Store, input: AuditInput): Promise<AuditEvent> {
  const event: AuditEvent = { id: randomUUID(), at: unixNow(), ...input };
  try {
    await store.lpush(AUDIT_KEY, event);
    await store.ltrim(AUDIT_KEY, 0, AUDIT_MAX_EVENTS - 1);
  } catch {
    console.warn("could not record audit event");
  }
  return event;
}

export async function readAuditEvents(store: Store, limit = 50): Promise<AuditEvent[]> {
  const count = Math.min(200, Math.max(1, Math.trunc(limit)));
  return store.lrange<AuditEvent>(AUDIT_KEY, 0, count - 1);
}

/** Maps an API failure to an audit reason for blocked/limit attempts. */
export function auditReason(error: unknown): AuditReason | undefined {
  if (!(error instanceof ApiException)) return undefined;
  if (error.code === "OVER_CAP") return "limit";
  if (error.code !== "NOT_ALLOWED") return undefined;
  const message = error.message.toLowerCase();
  if (message.includes("block list")) return "blocked_address";
  if (message.includes("traveller check")) return "kyc";
  if (message.includes("paused")) return "paused";
  return undefined;
}

/** Records a refused value-creation attempt (bad KYC, blocked address, cap, pause) if applicable. */
export async function auditRefusal(
  store: Store,
  action: AuditAction,
  error: unknown,
  context: Omit<AuditInput, "action" | "status" | "note"> = {},
): Promise<void> {
  if (!(error instanceof ApiException) || (error.code !== "NOT_ALLOWED" && error.code !== "OVER_CAP")) return;
  const reason = auditReason(error);
  await recordAuditEvent(store, {
    ...context,
    action,
    status: "blocked",
    ...(reason ? { reason } : {}),
    note: error.message,
  });
}
