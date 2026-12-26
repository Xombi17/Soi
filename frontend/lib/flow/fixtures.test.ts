import { encodeAbiParameters, encodeEventTopics, numberToHex, parseAbi } from "viem";
import type { Hex } from "@ethcm/api";
import type { RawLog } from "./events.ts";

export const id = (n: number) => numberToHex(n, { size: 32 });
export const PAYER: Hex = "0x1111111111111111111111111111111111111111";
export const OTHER: Hex = "0x2222222222222222222222222222222222222222";

const ABI = parseAbi([
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
  "event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt)",
  "event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash)",
  "event Refunded(bytes32 indexed orderId, address indexed payer, uint256 tokenAmount, address caller)",
]);

type Name = Extract<(typeof ABI)[number], { type: "event" }>["name"];

function log(eventName: Name, args: Record<string, unknown>, block: number, index = 0, tx = id(block * 100)): RawLog {
  const event = ABI.find((item) => item.name === eventName)!;
  const rest = event.inputs.filter((input) => !("indexed" in input && input.indexed));
  return {
    topics: encodeEventTopics({ abi: ABI, eventName, args } as never) as Hex[],
    data: encodeAbiParameters(rest, rest.map((input) => args[input.name]) as never),
    transactionHash: tx,
    blockNumber: numberToHex(block),
    logIndex: numberToHex(index),
  };
}

export const payLog = {
  paid: (order: number, block: number) =>
    log("PaymentReceived", { orderId: id(order), payer: PAYER, qrCommitment: id(7), thbSatang: 2000n, tokenAmount: 600_000n, refundableAt: 5n }, block),
  processing: (order: number, block: number) => log("ProcessingStarted", { orderId: id(order), processingAt: 5n }, block),
  settled: (order: number, block: number) =>
    log("Settled", { orderId: id(order), treasury: OTHER, tokenAmount: 600_000n, transRefHash: id(3) }, block),
  refunded: (order: number, block: number, caller: Hex = OTHER) =>
    log("Refunded", { orderId: id(order), payer: PAYER, tokenAmount: 600_000n, caller }, block),
};
