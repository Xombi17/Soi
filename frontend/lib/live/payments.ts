import { ORDER_STATUSES, type Hex, type OrderStatus, type Receipt } from "@ethcm/api";

/** `quoted` means the wallet was asked and no payment is confirmed yet. */
export type PaymentStatus = OrderStatus | "expired";

export type Payment = {
  orderId: Hex;
  payer: Hex;
  satang: bigint;
  usdc: bigint;
  /** THB per USDC, as the quote gave it. */
  rate: string;
  maskedId: string;
  scannedPromptPay?: string;
  /** Unix seconds. */
  expiry: bigint;
  /** Milliseconds. */
  createdAt: number;
  txHash?: Hex;
  status: PaymentStatus;
  receipt?: Receipt;
};

export const isFinished = ({ status, receipt }: Payment) =>
  status === "refunded" || status === "expired" || (status === "settled" && receipt !== undefined);

const KEY = "ethcm.payments.v1";
const MAX_PAYMENTS = 20;
const EMPTY: readonly Payment[] = [];
const STATUSES: readonly unknown[] = [...ORDER_STATUSES, "expired"];

const isHex = (v: unknown, bytes: number): v is Hex =>
  typeof v === "string" && v.length === 2 + bytes * 2 && /^0x[0-9a-fA-F]+$/.test(v);
const isDecimal = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);
const isString = (v: unknown): v is string => typeof v === "string";
const isMaskedPromptPay = (v: unknown): v is string =>
  isString(v) && /^(Phone|National ID|E-wallet) \*{4}\d{4}$/.test(v);

function readReceipt(v: unknown): Receipt | undefined {
  const r = v as Record<keyof Receipt, unknown> | null | undefined;
  if (!r || !isString(r.ref) || !/^DEMO-\d+$/.test(r.ref)) return undefined;
  if (!isString(r.thb) || !isString(r.usdc) || !isString(r.rate)) return undefined;
  if (!isHex(r.txHash, 32) || !isHex(r.transRefHash, 32)) return undefined;
  return { ref: r.ref, thb: r.thb, usdc: r.usdc, rate: r.rate, txHash: r.txHash, transRefHash: r.transRefHash };
}

function readPayment(v: unknown): Payment | undefined {
  const p = v as Record<keyof Payment, unknown> | null;
  if (!p || typeof p !== "object") return undefined;
  if (!isHex(p.orderId, 32) || !isHex(p.payer, 20)) return undefined;
  if (!isDecimal(p.satang) || !isDecimal(p.usdc) || !isDecimal(p.expiry)) return undefined;
  if (!isString(p.rate) || !isString(p.maskedId) || !STATUSES.includes(p.status)) return undefined;
  if (typeof p.createdAt !== "number") return undefined;
  if (p.txHash !== undefined && !isHex(p.txHash, 32)) return undefined;
  const receipt = readReceipt(p.receipt);
  return {
    orderId: p.orderId, payer: p.payer, rate: p.rate, maskedId: p.maskedId, createdAt: p.createdAt,
    satang: BigInt(p.satang), usdc: BigInt(p.usdc), expiry: BigInt(p.expiry),
    status: p.status as PaymentStatus,
    ...(isMaskedPromptPay(p.scannedPromptPay) && { scannedPromptPay: p.scannedPromptPay }),
    ...(p.txHash !== undefined && { txHash: p.txHash }),
    ...(receipt && { receipt }),
  };
}

function decode(raw: string | null): readonly Payment[] {
  if (!raw) return EMPTY;
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.map(readPayment).filter((p) => p !== undefined) : EMPTY;
  } catch {
    return EMPTY;
  }
}

const encode = (list: readonly Payment[]) =>
  JSON.stringify(list, (key, v) => {
    if (key === "scannedPromptPay" && !isMaskedPromptPay(v)) return undefined;
    return typeof v === "bigint" ? v.toString() : v;
  });

export type PaymentStorage = Pick<Storage, "getItem" | "setItem">;

export function createPaymentStore(storage: () => PaymentStorage | undefined) {
  const listeners = new Set<() => void>();
  // Holds the list for this tab when the browser refuses to write it.
  let unsaved: string | null = null;
  let seen: string | null = null;
  let snapshot: readonly Payment[] = EMPTY;

  const raw = () => {
    if (unsaved !== null) return unsaved;
    try {
      return storage()?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  };

  /** Newest first. The same array comes back until something changes. */
  function list(): readonly Payment[] {
    const next = raw();
    if (next !== seen) {
      seen = next;
      snapshot = decode(next);
    }
    return snapshot;
  }

  /** False when it could only be kept in memory. */
  function write(payments: readonly Payment[]): boolean {
    let finished = MAX_PAYMENTS - payments.filter((p) => !isFinished(p)).length;
    const text = encode(payments.filter((p) => !isFinished(p) || finished-- > 0));
    try {
      const target = storage();
      if (!target) throw new Error("no storage");
      target.setItem(KEY, text);
      unsaved = null;
    } catch {
      unsaved = text;
    }
    listeners.forEach((listener) => listener());
    return unsaved === null;
  }

  return {
    list,
    get: (orderId: Hex) => list().find((p) => p.orderId === orderId),
    save(payment: Payment): boolean {
      const all = list();
      return write(
        all.some((p) => p.orderId === payment.orderId)
          ? all.map((p) => (p.orderId === payment.orderId ? payment : p))
          : [payment, ...all],
      );
    },
    update(orderId: Hex, patch: Partial<Omit<Payment, "orderId">>): boolean {
      return write(list().map((p) => (p.orderId === orderId ? { ...p, ...patch } : p)));
    },
    remove: (orderId: Hex): boolean => write(list().filter((p) => p.orderId !== orderId)),
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      // Another tab's changes.
      globalThis.addEventListener?.("storage", listener);
      return () => {
        listeners.delete(listener);
        globalThis.removeEventListener?.("storage", listener);
      };
    },
  };
}

const store = createPaymentStore(() => (typeof window === "undefined" ? undefined : window.localStorage));

export const getPayments = store.list;
export const getPayment = store.get;
export const savePayment = store.save;
export const updatePayment = store.update;
export const removePayment = store.remove;
export const subscribePayments = store.subscribe;
export const getServerPayments = () => EMPTY;
