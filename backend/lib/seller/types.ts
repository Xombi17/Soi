// Answers of POST and GET /api/booking/:id/seller. Additive to spec 3.3, so not in @ethcm/api.
import type { Hex } from "@ethcm/api";

export type SellerCheck = {
  name: "booking" | "terms" | "seller" | "price" | "deadline" | "complaint window";
  ok: boolean;
  /** Shown to visitors. */
  note: string;
};

export type SellerAnswer = {
  decision: "accepted" | "refused" | "waiting";
  seller: Hex;
  checks: SellerCheck[];
  txHash?: Hex;
};
