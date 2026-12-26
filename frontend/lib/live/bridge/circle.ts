import type { Hex } from "@ethcm/api";
import { MAX_FEE, type Fee } from "./amounts.ts";
import { CIRCLE_API, FINALITY, SIDES, otherSide, type Side } from "./routes.ts";

export type Sent = { owner: Hex; from: Side; amount: bigint };

export type CircleStatus = {
  complete: boolean;
  /** Both only once complete. */
  message?: Hex;
  attestation?: Hex;
  nonce?: Hex;
  delayReason?: string;
  forwardState?: string;
  mintHash?: Hex;
};

const bad = () => new Error("unexpected answer from Circle");
const object = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw bad();
  return v as Record<string, unknown>;
};
const isHash = (v: unknown): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);
const isBytes = (v: unknown): v is Hex => typeof v === "string" && v.length <= 4096 && /^0x(?:[0-9a-fA-F]{2})+$/.test(v);

function text(v: unknown): string | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (typeof v !== "string" || v.length > 100) throw bad();
  return v;
}

function hash(v: unknown): Hex | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (!isHash(v)) throw bad();
  return v;
}

export function checkFee(body: unknown): Fee {
  if (!Array.isArray(body)) throw bad();
  const entry = object(body.find((x) => object(x).finalityThreshold === FINALITY));
  const { minimumFee } = entry;
  const { med, high } = object(entry.forwardFee);
  if (typeof minimumFee !== "number" || !(minimumFee >= 0 && minimumFee <= 100)) throw bad();
  if (typeof high !== "number" || !Number.isInteger(high) || high < 0 || BigInt(high) > MAX_FEE) throw bad();
  if (typeof med !== "number" || !Number.isInteger(med) || med < 0 || med > high) throw bad();
  return { minimumFee, forward: BigInt(high), enough: BigInt(med) };
}

/** Byte ranges of a version 2 message: a header of 148 bytes, then the burn. */
function readMessage(message: Hex) {
  const at = (from: number, to: number) => message.slice(2 + from * 2, 2 + to * 2);
  if (message.length < 2 + 376 * 2) throw bad();
  return {
    source: Number(`0x${at(4, 8)}`),
    destination: Number(`0x${at(8, 12)}`),
    nonce: `0x${at(12, 44)}` as Hex,
    recipient: BigInt(`0x${at(184, 216)}`),
    amount: BigInt(`0x${at(216, 248)}`),
    sender: BigInt(`0x${at(248, 280)}`),
  };
}

/** Refuses an answer that is not about this transfer. */
export function checkStatus(body: unknown, sent: Sent): CircleStatus {
  const { messages } = object(body);
  if (!Array.isArray(messages) || messages.length === 0) throw bad();
  const m = object(messages[0]);
  if (typeof m.status !== "string") throw bad();
  const status: CircleStatus = {
    complete: m.status === "complete",
    delayReason: text(m.delayReason),
    forwardState: text(m.forwardState),
    // The one Circle saw arrive. Its own first attempt may have failed and been sent again.
    mintHash: hash(m.destinationMintTxHash) ?? hash(m.forwardTxHash),
  };
  if (!status.complete) return status;
  if (!isBytes(m.message) || !isBytes(m.attestation)) throw bad();
  const read = readMessage(m.message);
  if (read.source !== SIDES[sent.from].domain || read.destination !== SIDES[otherSide(sent.from)].domain) throw bad();
  if (read.recipient !== BigInt(sent.owner) || read.sender !== BigInt(sent.owner) || read.amount !== sent.amount) throw bad();
  return { ...status, message: m.message, attestation: m.attestation, nonce: read.nonce };
}

const get = (path: string) => fetch(`${CIRCLE_API}${path}`, { signal: AbortSignal.timeout(10_000), cache: "no-store" });

export async function fetchFee(from: Side): Promise<Fee> {
  const response = await get(`/v2/burn/USDC/fees/${SIDES[from].domain}/${SIDES[otherSide(from)].domain}?forward=true`);
  if (!response.ok) throw bad();
  return checkFee(await response.json());
}

/** Null while Circle has not seen the transaction. */
export async function fetchStatus(sent: Sent, sentHash: Hex): Promise<CircleStatus | null> {
  const response = await get(`/v2/messages/${SIDES[sent.from].domain}?transactionHash=${sentHash}`);
  if (response.status === 404) return null;
  if (!response.ok) throw bad();
  return checkStatus(await response.json(), sent);
}
