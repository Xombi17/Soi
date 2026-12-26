import { pad, type PublicClient } from "viem";
import type { Hex } from "@ethcm/api";
import { BRIDGE_ABI } from "./calls.ts";
import { FINALITY, SIDES, TOKEN_MESSENGER, otherSide } from "./routes.ts";
import type { Transfer } from "./store.ts";

/** The public RPCs refuse 10,000 blocks or more. */
const CHUNK = 9_000n;
export const MAX_CHUNKS = 12n;
/** Read again next time, in case the node was behind. */
const OVERLAP = 100n;

/**
 * The wallet's own send of this transfer, searched forwards from where it was started.
 * `next` is where to carry on. Rejects when the RPC does.
 */
export async function findSend(
  client: Pick<PublicClient, "getBlockNumber" | "getContractEvents">,
  t: Transfer,
  taken: ReadonlySet<string>,
  from: bigint = t.startBlock,
): Promise<{ hash?: Hex; next: bigint }> {
  const latest = await client.getBlockNumber({ cacheTime: 0 });
  const last = t.startBlock + CHUNK * MAX_CHUNKS - 1n;
  const end = latest < last ? latest : last;
  for (let fromBlock = from > t.startBlock ? from : t.startBlock; fromBlock <= end; fromBlock += CHUNK) {
    const toBlock = fromBlock + CHUNK - 1n < end ? fromBlock + CHUNK - 1n : end;
    const logs = await client.getContractEvents({
      address: TOKEN_MESSENGER,
      abi: BRIDGE_ABI,
      eventName: "DepositForBurn",
      args: { depositor: t.owner, burnToken: SIDES[t.from].usdc, minFinalityThreshold: FINALITY },
      fromBlock,
      toBlock,
    });
    const found = logs.find(({ args, transactionHash }) =>
      transactionHash && !taken.has(transactionHash.toLowerCase())
      && args.amount === t.amount && args.maxFee === t.maxFee
      && args.destinationDomain === SIDES[otherSide(t.from)].domain
      && args.mintRecipient?.toLowerCase() === pad(t.owner).toLowerCase());
    if (found?.transactionHash) return { hash: found.transactionHash, next: toBlock + 1n };
  }
  const next = end - OVERLAP + 1n;
  return { next: next > t.startBlock ? next : t.startBlock };
}
