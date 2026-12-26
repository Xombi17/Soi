import {
  ERROR_CODES,
  type ErrorCode, type Hex, type OrderResponse, type QuoteRequest, type QuoteResponse, type SettleRequest, type SettleResponse,
} from "@ethcm/api";

export type ApiFailureCode = ErrorCode | "OFFLINE";

export class ApiFailure extends Error {
  code: ApiFailureCode;
  constructor(code: ApiFailureCode, message: string) {
    super(message);
    this.name = "ApiFailure";
    this.code = code;
  }
}

const TIMEOUT_MS = 20_000;
// One settle request can wait for two transactions.
const SETTLE_TIMEOUT_MS = 150_000;

const isCode = (code: unknown): code is ErrorCode => (ERROR_CODES as readonly unknown[]).includes(code);

/** `as: "text"` returns the body unchanged. Errors are JSON either way. */
export async function request<T>(path: string, body: unknown, timeout: number, signal?: AbortSignal, as: "json" | "text" = "json"): Promise<T> {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  const limit = AbortSignal.timeout(timeout);
  let res: Response;
  let json: unknown;
  try {
    res = await fetch(`${base}${path}`, {
      ...(body !== undefined && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    if (as === "text") {
      const text = await res.text();
      if (res.ok) return text as T;
      json = JSON.parse(text);
    } else json = await res.json();
  } catch {
    throw new ApiFailure("OFFLINE", "Could not reach the server.");
  }
  if (res.ok && typeof json === "object" && json !== null) return json as T;
  const error = (json as { error?: { code?: unknown; message?: unknown } } | null)?.error;
  if (!isCode(error?.code)) throw new ApiFailure("OFFLINE", `The server answered HTTP ${res.status}.`);
  throw new ApiFailure(error.code, typeof error.message === "string" ? error.message : error.code);
}

export const requestQuote = (body: QuoteRequest, signal?: AbortSignal) =>
  request<QuoteResponse>("/api/quote", body, TIMEOUT_MS, signal);

export const settle = (body: SettleRequest, signal?: AbortSignal) =>
  request<SettleResponse>("/api/settle", body, SETTLE_TIMEOUT_MS, signal);

export const readOrder = (orderId: Hex, signal?: AbortSignal) =>
  request<OrderResponse>(`/api/order/${encodeURIComponent(orderId)}`, undefined, TIMEOUT_MS, signal);
