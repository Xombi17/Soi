import type { ApiError, ErrorCode } from "@ethcm/api";

const STATUS: Record<ErrorCode, number> = {
  BAD_QR: 400,
  NOT_ALLOWED: 403,
  QUOTE_EXPIRED: 410,
  OVER_CAP: 400,
  TX_NOT_FOUND: 404,
  BUSY: 409,
  CHAIN_ERROR: 502,
};

export class ApiException extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    // The code list is frozen, so some cases borrow a code whose usual status would mislead.
    readonly status: number = STATUS[code],
  ) {
    super(message);
    this.name = "ApiException";
  }
}

function body(code: ErrorCode, message: string, status: number): Response {
  return Response.json({ error: { code, message } } satisfies ApiError, { status });
}

export function errorResponse(e: unknown): Response {
  if (e instanceof ApiException) return body(e.code, e.message, e.status);
  // RPC errors can carry URLs with keys in them: log the original, never send it.
  console.error(e);
  return body("CHAIN_ERROR", "internal error", 500);
}
