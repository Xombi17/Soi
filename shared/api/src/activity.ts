// Server-backed activity, wallet links and export. Additive: not part of the frozen spec 3.3 shapes.

import type { Hex, OrderStatus, Receipt } from "./index.ts";

export type LinkedWallet = {
  address: Hex;
  linkedAt: number;
};

export type WalletChallengeResponse = {
  nonce: string;
  message: string;
  /** Unix seconds. */
  expiresAt: number;
};

export type LinkWalletRequest = {
  nonce: string;
  signature: Hex;
};

export type ActivityPayment = {
  kind: "payment";
  id: Hex;
  /** Milliseconds. */
  createdAt: number;
  payer: Hex;
  maskedId: string;
  thbSatang: string;
  tokenAmount: string;
  thbPerUsdc: string;
  expiry: string;
  status: OrderStatus | "expired";
  receipt?: Receipt;
};

export type ActivityBooking = {
  kind: "booking";
  id: Hex;
  /** Milliseconds. */
  createdAt: number;
  itemRef: string;
  seller: Hex;
  amount: string;
  serviceTime: string;
  acceptDeadline: string;
  complaintWindow: string;
  termsHash: Hex;
};

export type ActivityBridge = {
  kind: "bridge";
  id: Hex;
  /** Milliseconds. */
  createdAt: number;
  updatedAt: number;
  sender: Hex;
  ethWei: string;
  status: "pending" | "paid";
  tusdOut?: string;
  swapTxHash?: Hex;
  payoutTxHash?: Hex;
};

export type ActivityItem = ActivityPayment | ActivityBooking | ActivityBridge;

export type ActivityResponse = {
  items: ActivityItem[];
  nextCursor: string | null;
};

export type ActivitySyncRequest = {
  orderIds?: Hex[];
  bookings?: { id: Hex; createdAt?: number }[];
};

export type ActivitySyncResponse = {
  orders: number;
  bookings: number;
  linkedWallets: Hex[];
};
