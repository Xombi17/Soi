import type { AccountApiError, AccountErrorCode, ApiError, ErrorCode } from "@ethcm/api";

const STATUS: Record<ErrorCode | AccountErrorCode, number> = {
  BAD_QR: 400,
  NOT_ALLOWED: 403,
  QUOTE_EXPIRED: 410,
  OVER_CAP: 400,
  TX_NOT_FOUND: 404,
  BUSY: 409,
  CHAIN_ERROR: 502,
  UNAUTHENTICATED: 401,
  EMAIL_NOT_VERIFIED: 403,
  INVALID_ACCOUNT: 400,
  APP_NOT_VERIFIED: 403,
};

export class ApiException extends Error {
  constructor(
    readonly code: ErrorCode | AccountErrorCode,
    message: string,
    // The code list is frozen, so some cases borrow a code whose usual status would mislead.
    readonly status: number = STATUS[code],
    /** `cause` is logged for CHAIN_ERROR and never sent. */
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ApiException";
  }
}

function body(code: ErrorCode | AccountErrorCode, message: string, status: number): Response {
  const headers: HeadersInit = status === 401 ? { "WWW-Authenticate": "Bearer" } : {};
  return Response.json({ error: { code, message } } satisfies ApiError | AccountApiError, {
    status,
    headers,
  });
}

// RPC and Redis URLs carry keys or passwords. Greedy, so no tail of one is left behind.
const URLS = /(?:https?|wss?|rediss?):\/\/\S+/gi;
// Upstash errors end with the whole command, which holds stored values such as evidence text.
const COMMANDS = /command was:.*/gi;
const TOKENS = /\b(Basic|Bearer)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const HEX = /\b[a-fA-F0-9]{64,}\b/g;
// Long opaque tokens only; plain 0x-prefixed 40-hex addresses are public and stay readable.
const LONG_TOKEN = /\b(?!0x)(?=[A-Za-z0-9+/=]*[g-zG-Z+/=])[A-Za-z0-9+/=]{40,}\b/g;
const MAX_CAUSES = 5;

function clean(text: string): string {
  return text
    .replace(COMMANDS, "[command]")
    .replace(URLS, "[url]")
    .replace(TOKENS, "$1 [token]")
    .replace(JWT, "[jwt]")
    .replace(HEX, "[hex]")
    .replace(LONG_TOKEN, "[token]")
    .replace(/\s*(?:Request body|Raw Call Arguments|Contract Call|Docs|Version):[\s\S]*$/i, "")
    .trim();
}

function summary(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const { name, shortMessage, message } = error as Record<string, unknown>;
    // Only the short/first line is safe: viem appends request bodies and calldata below it.
    const text = shortMessage ?? message;
    const first = (typeof text === "string" ? text : String(text)).split(/\r?\n/)[0] ?? "";
    return `${String(name)}: ${clean(first)}`;
  }
  return clean(String(error).split(/\r?\n/)[0] ?? "");
}

/**
 * Safe log description: names and first lines only, URL/credentials/commands stripped, no stacks
 * or causes beyond five. Request bodies, calldata, evidence text and tokens never reach logs here.
 */
export function describeError(error: unknown): string {
  const lines: string[] = [];
  const seen = new WeakSet<object>();
  let current = error;
  for (let depth = 0; depth <= MAX_CAUSES && current != null; depth++) {
    if (current !== null && typeof current === "object") {
      if (seen.has(current)) break;
      seen.add(current);
    }
    lines.push(summary(current));
    current = current !== null && typeof current === "object"
      ? (current as { cause?: unknown }).cause
      : undefined;
    if (current != null) lines.push("caused by:");
  }
  return lines.join("\n");
}

export function errorResponse(e: unknown): Response {
  if (e instanceof ApiException) {
    // The client gets a short fixed message, so the log is the only trace of what failed underneath.
    if (e.code === "CHAIN_ERROR") console.error(describeError(e));
    return body(e.code, e.message, e.status);
  }
  console.error(describeError(e));
  return body("CHAIN_ERROR", "internal error", 500);
}
