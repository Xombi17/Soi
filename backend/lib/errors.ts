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
const COMMANDS = /command was: .*/g;
const MAX_CAUSES = 5;

// Picks fields by name: a whole error object can carry URLs, headers and request bodies.
export function describeError(error: unknown): string {
  const lines: string[] = [];
  let current = error;
  for (let depth = 0; depth <= MAX_CAUSES && current != null; depth++) {
    if (typeof current !== "object") {
      lines.push(String(current));
      break;
    }
    const { name, shortMessage, message, stack, cause } = current as Record<string, unknown>;
    const summary = typeof shortMessage === "string" ? shortMessage : message;
    lines.push(`${String(name)}: ${String(summary)}`);
    if (typeof stack === "string") lines.push(stack);
    current = cause;
    if (current != null) lines.push("caused by:");
  }
  return lines.join("\n").replace(COMMANDS, "[command]").replace(URLS, "[url]");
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
