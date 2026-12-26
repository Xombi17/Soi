import type { Hex, Receipt } from "@ethcm/api";
import { keccak256, toHex } from "viem";

export const exampleOrder = "0xa84167bf25baf4662af4ef711a7a83d8f8fe2897f805cdeab7399052c1cbfc29";
export const exampleTx = "0xd6dd0f77578d90e4d4041b86bfe05bcfd1596e803e4565e8f9d4f9a7b3d552fb";

export type Payout = {
  orderId: Hex; ref: string; transRefHash: Hex; simulated: boolean;
  processingTx?: Hex; settlementTx?: Hex;
};

export function matchesPayout(id: Hex, receipt: Pick<Receipt, "ref" | "transRefHash">, record: Payout) {
  return record.simulated === true && record.orderId === id && /^DEMO-\d+$/.test(receipt.ref)
    && record.ref === receipt.ref && record.transRefHash === receipt.transRefHash
    && keccak256(toHex(receipt.ref)) === record.transRefHash;
}
