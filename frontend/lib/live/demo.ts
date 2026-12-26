import type { Hex, Receipt } from "@ethcm/api";
import { keccak256, toHex } from "viem";

export const exampleOrder = "0x3561ef4e25dcb6cbea3633dfec573cd1c90471a7293e047d5f244d4b5e948077";
export const exampleTx = "0xff1af28832bcb910a099fd84cdcca6b31d323238d394569d102e2332b24adcdc";

export type Payout = {
  orderId: Hex; ref: string; transRefHash: Hex; simulated: boolean;
  processingTx?: Hex; settlementTx?: Hex;
};

export function matchesPayout(id: Hex, receipt: Pick<Receipt, "ref" | "transRefHash">, record: Payout) {
  return record.simulated === true && record.orderId === id && /^DEMO-\d+$/.test(receipt.ref)
    && record.ref === receipt.ref && record.transRefHash === receipt.transRefHash
    && keccak256(toHex(receipt.ref)) === record.transRefHash;
}
