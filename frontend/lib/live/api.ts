import {
  ACCOUNT_ERROR_CODES, ERROR_CODES,
  type AccountErrorCode,
  type ErrorCode, type Hex, type OrderResponse, type QuoteRequest, type QuoteResponse, type SettleRequest, type SettleResponse,
} from "@ethcm/api";
import { getLogin } from "../account/session.ts";
import { isSecureUrl } from "../security.ts";

export type ApiFailureCode = ErrorCode | AccountErrorCode | "OFFLINE";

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

const isCode = (code: unknown): code is Exclude<ApiFailureCode, "OFFLINE"> => ([...ERROR_CODES, ...ACCOUNT_ERROR_CODES] as readonly unknown[]).includes(code);

// Value-creating routes carry the token; finishing and refunding a payment must work without a login.
const NEEDS_LOGIN = /^\/api\/(me(\/.*)?|activity(\/.*)?|quote|booking|booking\/[^/]+\/seller|bridge\/.*)$/;
type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** `as: "text"` returns the body unchanged. Errors are JSON either way. */
export async function request<T>(path: string, body: unknown, timeout: number, signal?: AbortSignal, as: "json" | "text" = "json", method: Method = body === undefined ? "GET" : "POST"): Promise<T> {
  const login = NEEDS_LOGIN.test(path) ? getLogin() : undefined;
  // Offline, the SDK cannot renew a token: send none and let the server answer.
  const token = async (fresh: boolean) => (login ? login.token(fresh).catch(() => null) : null);
  const send = (held: string | null) => once<T>(path, body, timeout, signal, as, method, held);
  const held = await token(false);
  try {
    return await send(held);
  } catch (error) {
    if (!login || !held || !(error instanceof ApiFailure) || (error.code !== "UNAUTHENTICATED" && error.code !== "EMAIL_NOT_VERIFIED")) throw error;
    // The server refused before doing anything, so asking again is safe.
    try {
      return await send(await token(true));
    } catch (again) {
      if (again instanceof ApiFailure && (again.code === "UNAUTHENTICATED" || again.code === "EMAIL_NOT_VERIFIED")) login.refused(again.code);
      throw again;
    }
  }
}

async function once<T>(path: string, body: unknown, timeout: number, signal: AbortSignal | undefined, as: "json" | "text", method: Method, token: string | null): Promise<T> {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  if (base && !isSecureUrl(base)) throw new ApiFailure("OFFLINE", "The API address must use HTTPS.");
  const limit = AbortSignal.timeout(timeout);
  let res: Response;
  let json: unknown;
  try {
    res = await fetch(`${base}${path}`, {
      ...(method !== "GET" && { method }),
      ...(method === "GET" && { cache: "no-store" as const }),
      ...((body !== undefined || token) && { headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(token && { authorization: `Bearer ${token}` }) } }),
      ...(body !== undefined && { body: JSON.stringify(body) }),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    });
    if (res.status === 204) return undefined as T;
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
