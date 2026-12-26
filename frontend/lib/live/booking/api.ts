import type { BookingRequest, BookingResponse, DisputeRequest, DisputeResponse, EvidenceRequest, EvidenceResponse, Hex } from "@ethcm/api";
import { ApiFailure, request } from "../api.ts";

const TIMEOUT_MS = 20_000;
// The agent answers only once its transaction is mined.
const AGENT_TIMEOUT_MS = 60_000;

const path = (id: Hex, end: string) => `/api/booking/${encodeURIComponent(id)}/${end}`;

// The API's first address. Evidence links already on chain use it and cannot change.
const FIRST_API = "https://ethchiangmai-api.vercel.app";

/** Whether `uri` is an evidence link of this booking on our own API. */
function isEvidenceUri(id: Hex, uri: string): boolean {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/+$/, "");
  const start = [base, FIRST_API].map((api) => `${api}/api/booking/`).find((s) => uri.startsWith(s));
  if (!base || !start) return false;
  const found = /^(0x[0-9a-fA-F]{64})\/evidence\?e=0x[0-9a-fA-F]{64}$/.exec(uri.slice(start.length));
  return found?.[1].toLowerCase() === id.toLowerCase();
}

function ours(id: Hex, uri: unknown): string {
  if (typeof uri !== "string" || !isEvidenceUri(id, uri)) throw new ApiFailure("NOT_ALLOWED", "This is not evidence of this booking.");
  return uri;
}

export const createBooking = (body: BookingRequest, signal?: AbortSignal) =>
  request<BookingResponse>("/api/booking", body, TIMEOUT_MS, signal);

/** The exact text `termsHash` covers. */
export const readTerms = (id: Hex, signal?: AbortSignal) =>
  request<string>(path(id, "terms"), undefined, TIMEOUT_MS, signal, "text");

export async function postEvidence(id: Hex, text: string, signal?: AbortSignal): Promise<EvidenceResponse> {
  const answer = await request<EvidenceResponse>(path(id, "evidence"), { text } satisfies EvidenceRequest, TIMEOUT_MS, signal);
  return { evidenceUri: ours(id, answer.evidenceUri) };
}

/** Unchecked: pass `tx` to `checkDispute` and sign only what that returns. */
export const buildDispute = (id: Hex, evidenceUri: string, signal?: AbortSignal) =>
  request<DisputeResponse>(path(id, "dispute"), { evidenceUri } satisfies DisputeRequest, TIMEOUT_MS, signal);

/** The document to submit to the court, unchanged. */
export async function readEvidenceText(id: Hex, uri: string, signal?: AbortSignal): Promise<string> {
  const checked = ours(id, uri);
  return request<string>(checked.slice(checked.indexOf("/api/booking/")), undefined, TIMEOUT_MS, signal, "text");
}

/** Asks the seller's agent to look at the booking. Unchecked: pass it to `readAnswer`. */
export const askSellerAgent = (id: Hex) => request<unknown>(path(id, "seller"), {}, AGENT_TIMEOUT_MS);

/** Its last answer, unchecked. */
export const readSellerAnswer = (id: Hex, signal?: AbortSignal) => request<unknown>(path(id, "seller"), undefined, TIMEOUT_MS, signal);
