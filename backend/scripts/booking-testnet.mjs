// Runs one booking to a filed Kleros dispute on Arbitrum Sepolia, through a running API.
//   node backend/scripts/booking-testnet.mjs
//   node backend/scripts/booking-testnet.mjs refund
//   node backend/scripts/booking-testnet.mjs seller <bookingId>
//   node backend/scripts/booking-testnet.mjs evidence <bookingId> <evidenceUri>
//   node backend/scripts/booking-testnet.mjs check <bookingId>
// Settings: API_URL, BOOKING_ADDRESS, TEST_PAYER_KEY, TEST_SELLER_KEY, ARBITRUM_SEPOLIA_RPC_URL
// (optional). Output never holds a key or an RPC URL, so library error messages are not printed.
import { setTimeout as sleep } from "node:timers/promises";

import {
  createPublicClient,
  createWalletClient,
  formatUnits,
  http,
  isAddress,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseEther,
  parseEventLogs,
  parseUnits,
  stringToBytes,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { arbitrumSepolia } from "viem/chains";
import { evidenceMessage } from "../lib/evidence-message.ts";

const USDC = "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d";
const EVIDENCE_MODULE = "0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397";
/** `dispute(bytes32,string)` */
const DISPUTE_SELECTOR = "0x84146b9d";
const MAX_FEE = parseEther("0.002");
const PAYER_MIN_ETH = parseEther("0.002");
const SELLER_MIN_ETH = parseEther("0.0002");
const AMOUNT_USDC = "1.00";
const AMOUNT = parseUnits(AMOUNT_USDC, 6);
const FILING = {
  itemRef: "Testnet demo: Doi Suthep sunrise tour",
  aheadSeconds: 3600,
  claim: "The guide never came to the meeting point, so the tour did not happen.",
};
// Every sentence of the claim has to be true when sent, so this run waits out the booked time.
const REFUND = {
  itemRef: "Testnet demo: Chiang Mai night market walking tour",
  // Room for approve, offer and accept: the API clamps the accept deadline to the service time.
  aheadSeconds: 240,
  claim:
    "This is a testnet demo booking. The seller accepted it on chain. The booked start time in the terms below has passed. No guide came to the meeting point, no tour took place, and the seller offered no replacement. The seller confirms this in a separate statement sent from the seller's own address. I ask for ruling 2, a full refund to the payer.",
  sellerConfirms: true,
};
/** A tx is not mined in the block just read, so accept stops this long before its deadline. */
const ACCEPT_MARGIN_S = 30;
const PASSED_S = 60;
const WAIT_MS = 60_000;
const POLL_MS = 3_000;
const REQUEST_MS = 30_000;

const USDC_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
const BOOKING_ABI = parseAbi([
  "function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash)",
  "function accept(bytes32 bookingId)",
]);
const EVIDENCE_ABI = parseAbi([
  "function submitEvidence(uint256 _arbitratorDisputeID, string _evidence)",
  "event Evidence(uint256 indexed _arbitratorDisputeID, address indexed _party, string _evidence)",
]);

const USAGE = `usage: node backend/scripts/booking-testnet.mjs
       node backend/scripts/booking-testnet.mjs refund
       node backend/scripts/booking-testnet.mjs seller <bookingId>
       node backend/scripts/booking-testnet.mjs evidence <bookingId> <evidenceUri>
       node backend/scripts/booking-testnet.mjs check <bookingId>`;

/** A refusal whose message is safe to print. */
class Stop extends Error {}
function stop(message) {
  throw new Stop(message);
}

let step = "settings";
const sent = [];

const setting = (name) => process.env[name] || stop(`${name} is not set`);

function account(name) {
  const key = setting(name);
  try {
    return privateKeyToAccount(key);
  } catch {
    stop(`${name} is not a valid private key`);
  }
}

function settings(...keys) {
  const apiUrl = setting("API_URL").replace(/\/+$/, "");
  const contract = setting("BOOKING_ADDRESS");
  if (!isAddress(contract)) stop("BOOKING_ADDRESS is not an address");
  const accounts = keys.map(account);
  const transport = http(
    process.env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc",
  );
  const reader = createPublicClient({ chain: arbitrumSepolia, transport });
  const wallets = accounts.map((a) =>
    createWalletClient({ account: a, chain: arbitrumSepolia, transport }),
  );
  return { apiUrl, contract, reader, wallets };
}

async function confirmChain({ reader }) {
  step = "chain check";
  if ((await reader.getChainId()) !== arbitrumSepolia.id) {
    stop(`the RPC is not on Arbitrum Sepolia (chain ${arbitrumSepolia.id})`);
  }
}

async function get(url, body, headers) {
  const res = await fetch(url, {
    ...(body && {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    }),
    // fetch would carry x-agent-key along a redirect to another host.
    ...(headers?.["x-agent-key"] && { redirect: "error" }),
    signal: AbortSignal.timeout(REQUEST_MS),
  });
  if (!res.ok) {
    const code = (await res.json().catch(() => null))?.error?.code;
    stop(`FAIL at ${step}: HTTP ${res.status}${code ? ` ${code}` : ""}`);
  }
  return res;
}

// Our API only: links read through `get` never carry the key.
const api = ({ apiUrl }, path, body, headers) => {
  const key = process.env.AGENT_API_KEY;
  return get(`${apiUrl}/api/booking${path}`, body, key ? { ...headers, "x-agent-key": key } : headers);
};

async function mined({ reader }, label, hash) {
  console.log(`${label}: ${hash}`);
  sent.push(`${label}: ${hash}`);
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: WAIT_MS });
  if (receipt.status !== "success") stop(`${label} reverted: ${hash}`);
  return receipt;
}

async function shows(run, bookingId, status) {
  step = `waiting for ${status}`;
  const deadline = Date.now() + WAIT_MS;
  let last;
  for (;;) {
    try {
      const booking = await (await api(run, `/${bookingId}`)).json();
      last = booking.status;
      if (last === status && (status !== "disputed" || booking.disputeId !== undefined)) {
        console.log(`API status: ${status}`);
        return booking;
      }
    } catch (error) {
      // The tx is already mined, so a failed read is worth repeating.
      last = error instanceof Stop ? error.message : error?.name;
    }
    if (Date.now() >= deadline) stop(`the API did not show ${status} in time, last: ${last}`);
    await sleep(POLL_MS);
  }
}

/** Jurors see only what the EvidenceModule emits, and only once the dispute exists. */
async function emitEvidence(run, wallet, disputeId, text, { label = "submitEvidence", party } = {}) {
  const id = BigInt(disputeId);
  const hash = await wallet.writeContract({
    address: EVIDENCE_MODULE,
    abi: EVIDENCE_ABI,
    functionName: "submitEvidence",
    args: [id, text],
  });
  const receipt = await mined(run, label, hash);
  const emitted = parseEventLogs({
    abi: EVIDENCE_ABI,
    eventName: "Evidence",
    logs: receipt.logs,
  }).some(
    ({ address, args }) =>
      isAddressEqual(address, EVIDENCE_MODULE) &&
      args._arbitratorDisputeID === id &&
      args._evidence === text &&
      (!party || isAddressEqual(args._party, party)),
  );
  if (!emitted) stop(`the receipt has no Evidence event for dispute ${disputeId}: ${hash}`);
}

async function submitEvidence(run, wallet, disputeId, evidenceUri) {
  step = "submitEvidence";
  const text = await (await get(evidenceUri)).text();
  await emitEvidence(run, wallet, disputeId, text);
}

const chainTime = async ({ reader }) => Number((await reader.getBlock()).timestamp);

// Not sent through the API: it would label this text as the payer's claim.
async function sellerStatement(run, wallet, bookingId, disputeId) {
  step = "reading the terms";
  const terms = await (await api(run, `/${bookingId}/terms`)).text();
  const named = terms.match(/^Seller: (0x[0-9a-fA-F]{40})$/m)?.[1];
  const serviceTime = Number(terms.match(/^Service time: .* \(unix (\d+)\)$/m)?.[1]);
  if (!named || !serviceTime) stop("the terms do not name the seller and service time");
  const { address } = wallet.account;
  if (!isAddressEqual(named, address)) stop("the terms name a seller other than TEST_SELLER_KEY");

  // The statement says the booked time was missed, so it must not go out before that time.
  step = "service time check";
  if ((await chainTime(run)) < serviceTime) stop("the booked start time has not passed on chain");

  step = "seller statement";
  const start = `${new Date(serviceTime * 1000).toISOString()} (unix ${serviceTime})`;
  const text = JSON.stringify({
    name: "Seller's statement",
    description: `This is a testnet demo booking. I am the seller, ${address}, and I send this from that address. I accepted booking ${bookingId} on chain. I confirm that I did not send a guide and that the tour did not take place at the booked start time, ${start}. I have no evidence of delivery. I do not contest a full refund to the payer, which is ruling 2 in the booking terms.`,
  });
  await emitEvidence(run, wallet, disputeId, text, {
    label: "submitEvidence (seller)",
    party: address,
  });
}

async function passServiceTime(run, serviceTime) {
  step = "waiting for the service time";
  const target = serviceTime + PASSED_S;
  let now = await chainTime(run);
  const seconds = Math.max(0, target - now);
  console.log(`waiting about ${seconds} s for the booked time to pass, nothing needs to be done`);
  const deadline = Date.now() + seconds * 1000 + 5 * WAIT_MS;
  while (now < target) {
    if (Date.now() >= deadline) {
      stop("the chain did not pass the booked time: the booking is accepted, with no dispute");
    }
    await sleep(POLL_MS);
    // One failed read must not end a run that is already paid for.
    now = await chainTime(run).catch(() => now);
  }
}

function summary(bookingId, disputeId) {
  console.log(`\nbooking id: ${bookingId}`);
  console.log(`dispute id: ${disputeId}`);
  for (const line of sent) console.log(line);
  console.log(`watch: node backend/scripts/watch-dispute.mjs sepolia ${disputeId}`);
}

async function file(plan) {
  const run = settings("TEST_PAYER_KEY", "TEST_SELLER_KEY");
  const { contract, reader } = run;
  const [payer, seller] = run.wallets;

  // Everything that can be checked without spending is checked first.
  await confirmChain(run);
  step = "BOOKING_ADDRESS check";
  if (!(await reader.getCode({ address: contract }))) {
    stop("BOOKING_ADDRESS has no contract on Arbitrum Sepolia");
  }
  step = "balance check";
  const ether = (wallet) => reader.getBalance({ address: wallet.account.address });
  const usdc = await reader.readContract({
    address: USDC,
    abi: USDC_ABI,
    functionName: "balanceOf",
    args: [payer.account.address],
  });
  if ((await ether(payer)) < PAYER_MIN_ETH) stop("the payer needs at least 0.002 ETH");
  if (usdc < AMOUNT) stop(`the payer needs at least ${AMOUNT_USDC} USDC`);
  if ((await ether(seller)) < SELLER_MIN_ETH) stop("the seller needs at least 0.0002 ETH");

  step = "booking";
  const booking = await (
    await api(run, "", {
      itemRef: plan.itemRef,
      seller: seller.account.address,
      amountUsdc: AMOUNT_USDC,
      serviceTime: Math.floor(Date.now() / 1000) + plan.aheadSeconds,
    })
  ).json();
  const { bookingId, termsHash, serviceTime, acceptDeadline, complaintWindow } = booking;
  // The evidence link is built on the same base, and it goes on chain for jurors to open.
  if (!booking.termsUri.startsWith("https://")) {
    stop("the API's links are not https: set PUBLIC_API_URL on the server");
  }
  console.log(`booking id: ${bookingId}`);

  step = "approve";
  await mined(
    run,
    "approve",
    await payer.writeContract({
      address: USDC,
      abi: USDC_ABI,
      functionName: "approve",
      args: [contract, AMOUNT],
    }),
  );
  step = "offer";
  await mined(
    run,
    "offer",
    await payer.writeContract({
      address: contract,
      abi: BOOKING_ABI,
      functionName: "offer",
      args: [
        bookingId,
        seller.account.address,
        AMOUNT,
        BigInt(serviceTime),
        BigInt(acceptDeadline),
        BigInt(complaintWindow),
        termsHash,
      ],
    }),
  );
  await shows(run, bookingId, "offered");
  step = "accept";
  if (plan.sellerConfirms && (await chainTime(run)) > acceptDeadline - ACCEPT_MARGIN_S) {
    const closes = new Date(acceptDeadline * 1000).toISOString();
    stop(
      `too late to accept, so accept was not sent: the deadline is ${closes}. After it the payer can call cancel(${bookingId}) on ${contract} to take the USDC back`,
    );
  }
  await mined(
    run,
    "accept",
    await seller.writeContract({
      address: contract,
      abi: BOOKING_ABI,
      functionName: "accept",
      args: [bookingId],
    }),
  );
  await shows(run, bookingId, "accepted");
  if (plan.sellerConfirms) await passServiceTime(run, serviceTime);

  step = "evidence";
  const expiresAt = Math.floor(Date.now() / 1000) + 120;
  const message = evidenceMessage({
    chainId: arbitrumSepolia.id,
    contract,
    bookingId,
    evidenceHash: keccak256(stringToBytes(plan.claim)),
    expiresAt,
  });
  const signature = await payer.signMessage({ message });
  const posted = await api(run, `/${bookingId}/evidence`, { text: plan.claim }, {
    "X-Evidence-Expires-At": String(expiresAt),
    "X-Evidence-Signature": signature,
  });
  const { evidenceUri } = await posted.json();
  if (!evidenceUri.startsWith("https://")) stop("evidenceUri is not an https link");
  console.log(`evidenceUri: ${evidenceUri}`);
  console.log(
    `if the dispute is mined but the run stops: booking-testnet.mjs evidence ${bookingId} '${evidenceUri}'`,
  );
  if (plan.sellerConfirms) {
    console.log(`and for the seller's statement: booking-testnet.mjs seller ${bookingId}`);
  }

  step = "dispute";
  const { tx } = await (await api(run, `/${bookingId}/dispute`, { evidenceUri })).json();
  // A server wrote this tx, so it is checked before it is signed.
  if (tx.chainId !== arbitrumSepolia.id) stop("the dispute tx is for another chain");
  if (!isAddress(tx.to) || !isAddressEqual(tx.to, contract)) {
    stop("the dispute tx does not go to BOOKING_ADDRESS");
  }
  if (!tx.data.startsWith(DISPUTE_SELECTOR)) stop("the dispute tx does not call dispute");
  if (BigInt(tx.value) > MAX_FEE) stop("the dispute tx pays more than 0.002 ETH");
  await mined(
    run,
    "dispute",
    await payer.sendTransaction({ to: tx.to, data: tx.data, value: BigInt(tx.value) }),
  );
  const { disputeId } = await shows(run, bookingId, "disputed");

  // At once: the evidence period is short.
  await submitEvidence(run, payer, disputeId, evidenceUri);
  if (plan.sellerConfirms) await sellerStatement(run, seller, bookingId, disputeId);
  summary(bookingId, disputeId);
}

async function statement(bookingId) {
  const run = settings("TEST_SELLER_KEY");
  await confirmChain(run);
  step = "reading the dispute id";
  const { disputeId } = await (await api(run, `/${bookingId}`)).json();
  if (disputeId === undefined) stop("this booking has no dispute");

  await sellerStatement(run, run.wallets[0], bookingId, disputeId);
  summary(bookingId, disputeId);
}

async function evidence(bookingId, evidenceUri) {
  const run = settings("TEST_PAYER_KEY");

  step = "arguments";
  const url = URL.canParse(evidenceUri) ? new URL(evidenceUri) : undefined;
  if (url?.protocol !== "https:") stop("evidenceUri is not an https link");
  if (!url.pathname.toLowerCase().endsWith(`/api/booking/${bookingId.toLowerCase()}/evidence`)) {
    stop("evidenceUri is not evidence of this booking");
  }

  await confirmChain(run);
  step = "reading the dispute id";
  const { disputeId } = await (await api(run, `/${bookingId}`)).json();
  if (disputeId === undefined) stop("this booking has no dispute");

  await submitEvidence(run, run.wallets[0], disputeId, evidenceUri);
  summary(bookingId, disputeId);
}

async function check(bookingId) {
  const run = settings();
  const { contract, reader } = run;
  await confirmChain(run);

  step = "reading the booking";
  const { status, ruling, txHashes } = await (await api(run, `/${bookingId}`)).json();
  if (status !== "ruled") stop(`the booking is ${status}, not ruled`);
  const hash = txHashes.at(-1) ?? stop("the API gave no tx hash for the ruling");

  step = "reading the terms";
  const terms = await (await api(run, `/${bookingId}/terms`)).text();
  const seller = terms.match(/^Seller: (0x[0-9a-fA-F]{40})$/m)?.[1];
  const written = terms.match(/^Amount: (\d+(?:\.\d+)?) USDC$/m)?.[1];
  if (!seller || !written) stop("the terms do not name the seller and amount");
  const amount = parseUnits(written, 6);

  step = "reading the ruling tx";
  const receipt = await reader.getTransactionReceipt({ hash });
  const paid = new Map();
  for (const { address, args } of parseEventLogs({
    abi: USDC_ABI,
    eventName: "Transfer",
    logs: receipt.logs,
  })) {
    if (!isAddressEqual(address, USDC) || !isAddressEqual(args.from, contract)) continue;
    paid.set(args.to, (paid.get(args.to) ?? 0n) + args.value);
  }

  console.log(`ruling: ${ruling}`);
  let total = 0n;
  let toSeller = 0n;
  let others = 0;
  for (const [to, value] of paid) {
    const isSeller = isAddressEqual(to, seller);
    console.log(`paid ${formatUnits(value, 6)} USDC to ${to}${isSeller ? " (seller)" : ""}`);
    total += value;
    if (isSeller) toSeller = value;
    else others++;
  }

  const half = amount / 2n;
  const matches =
    total === amount &&
    (ruling <= 1
      ? toSeller === amount
      : ruling === 2
        ? toSeller === 0n && others === 1
        : (toSeller === half || toSeller === amount - half) && others === 1);
  if (!matches) stop(`MISMATCH: these payments do not fit ruling ${ruling} of ${written} USDC`);
  console.log("the payments match the ruling");
}

const [mode, bookingId = "", evidenceUri = "", ...rest] = process.argv.slice(2);
const isId = /^0x[0-9a-fA-F]{64}$/.test(bookingId);

try {
  if (mode === undefined) await file(FILING);
  else if (mode === "refund" && !bookingId) await file(REFUND);
  else if (mode === "seller" && isId && !evidenceUri) await statement(bookingId);
  else if (mode === "evidence" && isId && evidenceUri && !rest.length) {
    await evidence(bookingId, evidenceUri);
  } else if (mode === "check" && isId && !evidenceUri) await check(bookingId);
  else stop(USAGE);
} catch (error) {
  const kind = [error?.name, error?.cause?.code].filter(Boolean).join(" ");
  console.error(error instanceof Stop ? error.message : `FAIL at ${step}: ${kind}`);
  process.exitCode = 1;
}
