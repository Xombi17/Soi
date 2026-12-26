import type { Hex } from "@ethcm/api";
import { deviceStorage } from "../../account/session.ts";

/** A booking made or opened on this device. Times are Unix seconds, `createdAt` milliseconds. */
export type StoredBooking = {
  id: Hex;
  item: string;
  seller: Hex;
  amount: bigint;
  serviceTime: bigint;
  acceptDeadline: bigint;
  complaintWindow: bigint;
  termsHash: Hex;
  createdAt: number;
};

const KEY = "ethcm.bookings.v1";
const MAX_BOOKINGS = 30;
const EMPTY: readonly StoredBooking[] = [];

const isHex = (v: unknown, bytes: number): v is Hex =>
  typeof v === "string" && v.length === 2 + bytes * 2 && /^0x[0-9a-fA-F]+$/.test(v);
const isDecimal = (v: unknown): v is string => typeof v === "string" && /^\d{1,30}$/.test(v);

function readEntry(v: unknown): StoredBooking | undefined {
  const b = v as Record<keyof StoredBooking, unknown> | null;
  if (!b || typeof b !== "object") return undefined;
  if (!isHex(b.id, 32) || !isHex(b.seller, 20) || !isHex(b.termsHash, 32)) return undefined;
  if (!isDecimal(b.amount) || !isDecimal(b.serviceTime) || !isDecimal(b.acceptDeadline) || !isDecimal(b.complaintWindow)) return undefined;
  if (typeof b.item !== "string" || typeof b.createdAt !== "number") return undefined;
  return {
    id: b.id, item: b.item, seller: b.seller, termsHash: b.termsHash, createdAt: b.createdAt,
    amount: BigInt(b.amount), serviceTime: BigInt(b.serviceTime), acceptDeadline: BigInt(b.acceptDeadline), complaintWindow: BigInt(b.complaintWindow),
  };
}

function decode(raw: string | null): readonly StoredBooking[] {
  if (!raw) return EMPTY;
  try {
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) ? list.map(readEntry).filter((b) => b !== undefined) : EMPTY;
  } catch {
    return EMPTY;
  }
}

const encode = (list: readonly StoredBooking[]) => JSON.stringify(list, (_, v) => (typeof v === "bigint" ? v.toString() : v));

export type BookingStorage = Pick<Storage, "getItem" | "setItem">;

export function createBookingStore(storage: () => BookingStorage | undefined) {
  const listeners = new Set<() => void>();
  // Holds the list for this tab when the browser refuses to write it.
  let unsaved: string | null = null;
  let seen: string | null = null;
  let snapshot: readonly StoredBooking[] = EMPTY;

  const raw = () => {
    if (unsaved !== null) return unsaved;
    try {
      return storage()?.getItem(KEY) ?? null;
    } catch {
      return null;
    }
  };

  /** Newest first. The same array comes back until something changes. */
  function list(): readonly StoredBooking[] {
    const next = raw();
    if (next !== seen) {
      seen = next;
      snapshot = decode(next);
    }
    return snapshot;
  }

  /** False when it could only be kept in memory. */
  function write(bookings: readonly StoredBooking[]): boolean {
    const text = encode(bookings.slice(0, MAX_BOOKINGS));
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
    get: (id: Hex) => list().find((b) => b.id === id),
    save(booking: StoredBooking): boolean {
      const all = list();
      return write(all.some((b) => b.id === booking.id) ? all.map((b) => (b.id === booking.id ? booking : b)) : [booking, ...all]);
    },
    remove: (id: Hex): boolean => write(list().filter((b) => b.id !== id)),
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

const store = createBookingStore(deviceStorage);

export const getBookings = store.list;
export const getBooking = store.get;
export const saveBooking = store.save;
export const removeBooking = store.remove;
export const subscribeBookings = store.subscribe;
export const getServerBookings = () => EMPTY;
