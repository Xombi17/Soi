import addresses from "@ethcm/contracts/addresses.json" with { type: "json" };
import type { PublicClient } from "viem";
import type { Hex } from "@ethcm/api";
import { BOOKING_ABI, COURT_ABI, DISPUTE_KIT_ABI, EVIDENCE_ABI } from "./abi.ts";
import { caseOf, type CourtCase } from "./proof.ts";
import { STATUS, type ChainBooking } from "./view.ts";

const network = addresses.arbitrumSepolia;

export const BOOKING_CHAIN_ID = 421614;
export const BOOKING_ADDRESS = network.contracts.ProtectedBooking.address as Hex;
export const BOOKING_USDC_ADDRESS = network.usdc as Hex;
export const COURT_ADDRESS = network.kleros.klerosCore as Hex;
export const BOOKING_DEPLOY_BLOCK = BigInt(network.contracts.ProtectedBooking.deployBlock);
// Not in addresses.json.
export const EVIDENCE_ADDRESS: Hex = "0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397";
// KlerosCore.disputeKits(1); not in addresses.json either.
export const DISPUTE_KIT_ADDRESS: Hex = "0x0c38f115D001d3b5bBec5e8D44f78C7B61A27D94";
/** The one seller on the API's allowlist. */
export const DEMO_SELLER: Hex = "0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795";

export const bookingTxUrl = (hash: Hex) => `https://sepolia.arbiscan.io/tx/${hash}`;

type Reader = Pick<PublicClient, "readContract">;

/** Null when the contract has no such booking. Rejects when the RPC does. */
export async function readBooking(client: Reader, id: Hex): Promise<ChainBooking | null> {
  const [payer, seller, amount, serviceTime, acceptDeadline, complaintWindow, termsHash, disputeId, ruling, status] =
    await client.readContract({ address: BOOKING_ADDRESS, abi: BOOKING_ABI, functionName: "bookings", args: [id] });
  if (status === STATUS.None) return null;
  return { payer, seller, amount, serviceTime, acceptDeadline, complaintWindow, termsHash, disputeId, ruling: Number(ruling), status };
}

/** The evidence link the dispute was filed with; empty before one. */
export const readEvidenceUri = (client: Reader, id: Hex): Promise<string> =>
  client.readContract({ address: BOOKING_ADDRESS, abi: BOOKING_ABI, functionName: "evidenceUri", args: [id] });

/** The court fee in wei, for the contract's own court settings. */
export async function readFee(client: Reader): Promise<bigint> {
  const extraData = await client.readContract({ address: BOOKING_ADDRESS, abi: BOOKING_ABI, functionName: "extraData" });
  return client.readContract({ address: COURT_ADDRESS, abi: COURT_ABI, functionName: "arbitrationCost", args: [extraData] });
}

/** Whether `party` has sent evidence. Rejects when the logs cannot be read: unknown is not "not sent". */
export async function evidenceSent(client: Pick<PublicClient, "getContractEvents">, disputeId: bigint, party: Hex): Promise<boolean> {
  const logs = await client.getContractEvents({
    address: EVIDENCE_ADDRESS,
    abi: EVIDENCE_ABI,
    eventName: "Evidence",
    args: { _arbitratorDisputeID: disputeId, _party: party },
    fromBlock: BOOKING_DEPLOY_BLOCK,
    toBlock: "latest",
  });
  return logs.length > 0;
}

/** The transaction that ruled on the booking, or null when the network shows none. */
export async function readRulingTx(client: Pick<PublicClient, "getContractEvents">, id: Hex): Promise<Hex | null> {
  const logs = await client.getContractEvents({
    address: BOOKING_ADDRESS,
    abi: BOOKING_ABI,
    eventName: "Ruled",
    args: { bookingId: id },
    fromBlock: BOOKING_DEPLOY_BLOCK,
    toBlock: "latest",
  });
  return logs.at(-1)?.transactionHash ?? null;
}

/** What the court was told and why it ruled. Rejects when the logs cannot be read. */
export async function readCase(client: Pick<PublicClient, "getContractEvents">, booking: Pick<ChainBooking, "disputeId" | "payer" | "seller" | "ruling">): Promise<CourtCase> {
  // The RPC refuses a range this long without the address.
  const range = { fromBlock: BOOKING_DEPLOY_BLOCK, toBlock: "latest", strict: true } as const;
  const [evidence, votes] = await Promise.all([
    client.getContractEvents({ ...range, address: EVIDENCE_ADDRESS, abi: EVIDENCE_ABI, eventName: "Evidence", args: { _arbitratorDisputeID: booking.disputeId } }),
    client.getContractEvents({ ...range, address: DISPUTE_KIT_ADDRESS, abi: DISPUTE_KIT_ABI, eventName: "VoteCast", args: { _coreDisputeID: booking.disputeId } }),
  ]);
  return caseOf(
    booking,
    evidence.map((l) => ({ party: l.args._party, document: l.args._evidence, blockNumber: l.blockNumber, logIndex: l.logIndex })),
    votes.map((l) => ({ choice: l.args._choice, justification: l.args._justification, blockNumber: l.blockNumber, logIndex: l.logIndex })),
  );
}
