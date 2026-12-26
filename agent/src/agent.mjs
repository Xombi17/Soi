// An autonomous agent that follows fixed rules: it books, reads a delivery report after the
// booked time and either releases the money or files a Kleros dispute. Arbitrum Sepolia only.
//   node --env-file=agent/.env agent/src/agent.mjs <reportFile>
// Output never holds a key or an RPC URL, so library error messages are not printed.
import { readFileSync, realpathSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import {
  createPublicClient,
  createWalletClient,
  decodeFunctionData,
  encodeFunctionData,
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
import { evidenceMessage } from "../../backend/lib/evidence-message.ts";

const CHAIN_ID = arbitrumSepolia.id;
export const USDC = "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d";
export const EVIDENCE_MODULE = "0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397";
export const MAX_VALUE = parseEther("0.002");
const AGENT_MIN_ETH = parseEther("0.002");
const SELLER_MIN_ETH = parseEther("0.0002");
const AMOUNT_USDC = "1.00";
export const AMOUNT = parseUnits(AMOUNT_USDC, 6);
const ITEM = "Testnet demo: Doi Suthep sunrise tour";
// Room for approve, offer and accept: the API clamps the accept deadline to the service time.
const AHEAD_S = 240;
/** A tx is not mined in the block just read, so accept stops this long before its deadline. */
const ACCEPT_MARGIN_S = 30;
const PASSED_S = 60;
const WAIT_MS = 60_000;
const POLL_MS = 3_000;
const REQUEST_MS = 30_000;
// The seller agent allows 20 requests a minute.
const ASK_MS = 7_000;
const MAX_NOTES = 500;

export const USDC_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);
export const BOOKING_ABI = parseAbi([
  "function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash)",
  "function accept(bytes32 bookingId)",
  "function release(bytes32 bookingId)",
  "function dispute(bytes32 bookingId, string _evidenceUri) payable",
]);
export const EVIDENCE_ABI = parseAbi([
  "function submitEvidence(uint256 _arbitratorDisputeID, string _evidence)",
  "event Evidence(uint256 indexed _arbitratorDisputeID, address indexed _party, string _evidence)",
]);

/** A refusal whose message is safe to print. */
class Stop extends Error {}
function stop(message) {
  throw new Stop(message);
}

export function parseReport(text) {
  const fields = {};
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [, name, value] =
      line.match(/^(Provider arrived|Service delivered|Notes):[ \t]*(.*?)[ \t]*$/) ??
      stop("the report has an unknown line");
    if (name in fields) stop(`the report repeats "${name}"`);
    if (name !== "Notes" && value !== "yes" && value !== "no") {
      stop(`"${name}" in the report must be yes or no`);
    }
    fields[name] = value;
  }
  const arrived = fields["Provider arrived"] ?? stop('the report has no "Provider arrived"');
  const delivered = fields["Service delivered"] ?? stop('the report has no "Service delivered"');
  if (arrived === "no" && delivered === "yes") {
    stop("the report is contradictory: the provider did not arrive but the service was delivered");
  }
  const notes = fields.Notes ?? "";
  if (notes.length > MAX_NOTES) stop(`the report's notes are over ${MAX_NOTES} characters`);
  return { arrived, delivered, notes };
}

/** The notes never reach a rule: they are free text from whoever wrote the report. */
export function decide({ arrived, delivered }, { serviceTime, now }) {
  if (now <= serviceTime) return { action: "wait", reason: "the booked time has not passed" };
  if (delivered === "yes") {
    return { action: "release", reason: "the report says the service was delivered" };
  }
  return {
    action: "dispute",
    reason: `the booked service time in the terms has passed and the service was not provided: the report says provider arrived: ${arrived}, service delivered: ${delivered}`,
  };
}

// A refusal's notes come from the API, so only short plain sentences are printed.
function reasons(checks) {
  const plain = (note) =>
    typeof note === "string" &&
    /^[A-Za-z0-9 ,.'-]{1,120}(?:: [A-Za-z0-9 .]{1,20})?$/.test(note) &&
    !/[0-9a-fA-F]{32}/.test(note);
  const notes = Array.isArray(checks)
    ? checks.filter((check) => check?.ok === false && plain(check.note)).map((check) => check.note)
    : [];
  return notes.length ? notes.join(". ") : "no reason was given";
}

function claim({ arrived, delivered, notes }, serviceTime, ownSeller) {
  const start = `${new Date(serviceTime * 1000).toISOString()} (unix ${serviceTime})`;
  return [
    "This is a testnet demo booking, filed by an autonomous agent that follows fixed rules.",
    ownSeller
      ? "The seller's accept is on chain; for this demo the agent's run sent it with a test seller key."
      : "The seller's accept is on chain. This agent's run did not send it and holds no seller key: it asked the booking service's seller agent, which follows fixed rules, to answer.",
    `The booked start time, ${start}, has passed.`,
    `The delivery report says: provider arrived: ${arrived}; service delivered: ${delivered}.`,
    ...(notes ? [`The reporter's own words, not checked: ${JSON.stringify(notes)}.`] : []),
    "I ask for ruling 2, a full refund to the payer.",
  ].join(" ");
}

/**
 * The only way out of the agent's wallets. Every tx is decoded and held to this run's booking, so
 * neither the API's answer nor the report can choose a target, an amount or an argument.
 */
function createGuard(chain, contract, expected, ownSeller) {
  let value = 0n;
  let approved = 0n;
  const id = (args) => args[0] === expected.bookingId;
  const rules = [
    [USDC, USDC_ABI, "agent", {
      approve: ([spender, amount]) =>
        isAddressEqual(spender, contract) && approved + amount <= AMOUNT,
    }],
    [contract, BOOKING_ABI, "agent", {
      offer: (args) =>
        id(args) && isAddressEqual(args[1], chain.seller) && args[2] === AMOUNT,
      release: id,
      dispute: (args) => id(args) && args[1] === expected.evidenceUri,
    }],
    ...(ownSeller ? [[contract, BOOKING_ABI, "seller", { accept: id }]] : []),
    [EVIDENCE_MODULE, EVIDENCE_ABI, "agent", {
      submitEvidence: ([dispute, text]) =>
        dispute === expected.disputeId && text === expected.evidenceText,
    }],
  ];

  return async function send(role, tx) {
    if (tx.chainId !== CHAIN_ID || (await chain.chainId()) !== CHAIN_ID) {
      stop(`not signed: the tx or the RPC is not on Arbitrum Sepolia (chain ${CHAIN_ID})`);
    }
    if (!isAddress(tx.to)) stop("not signed: the tx has no valid target");
    const targets = rules.filter(([to, , who]) => who === role && isAddressEqual(to, tx.to));
    if (!targets.length) stop("not signed: this target is not allowed");
    const [, abi, , checks] = targets[0];
    let call;
    try {
      call = decodeFunctionData({ abi, data: tx.data });
    } catch {
      stop("not signed: this function is not allowed");
    }
    const check = checks[call.functionName] ?? stop("not signed: this function is not allowed");
    // Re-encoding refuses bytes that the decoder ignores.
    const exact = encodeFunctionData({ abi, ...call }).toLowerCase() === tx.data.toLowerCase();
    if (!exact || !check(call.args)) {
      stop(`not signed: the arguments of ${call.functionName} are not this run's`);
    }
    const wei = BigInt(tx.value);
    const paysNothing = call.functionName !== "dispute";
    if (wei < 0n || (paysNothing && wei) || value + wei > MAX_VALUE) {
      stop("not signed: the tx pays more ETH than this run allows (0.002 ETH in all)");
    }
    value += wei;
    if (call.functionName === "approve") approved += call.args[1];
    return chain.send(role, { to: tx.to, data: tx.data, value: wei });
  };
}

async function runAgent(
  { apiUrl, agentKey, contract, chain, ownSeller, fetch, clock, readReport, signMessage, log },
  state,
) {
  const sent = [];
  const expected = {};
  const send = createGuard(chain, contract, expected, ownSeller);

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
      const safe = /^[A-Z_]{1,32}$/.test(code) ? ` ${code}` : "";
      stop(`FAIL at ${state.step}: HTTP ${res.status}${safe}`);
    }
    return res;
  }
  // Our API only: the evidence link is read through `get`, without the key.
  const api = async (path, body, headers) => {
    const sent = agentKey ? { ...headers, "x-agent-key": agentKey } : headers;
    return (await get(`${apiUrl}/api/booking${path}`, body, sent)).json();
  };

  async function mined(label, role, tx) {
    state.step = label;
    const hash = await send(role, { chainId: CHAIN_ID, value: 0n, ...tx });
    log(`${label}: ${hash}`);
    sent.push(`${label}: ${hash}`);
    const receipt = await chain.receipt(hash);
    if (receipt.status !== "success") stop(`${label} reverted: ${hash}`);
    return receipt;
  }
  const call = (to, abi, functionName, args) => ({
    to,
    data: encodeFunctionData({ abi, functionName, args }),
  });

  async function shows(status) {
    state.step = `waiting for ${status}`;
    const deadline = clock.now() + WAIT_MS;
    let last;
    for (;;) {
      try {
        const booking = await api(`/${state.bookingId}`);
        last = booking.status;
        // 0 is a valid dispute id.
        if (last === status && (status !== "disputed" || booking.disputeId !== undefined)) {
          log(`API status: ${status}`);
          return booking;
        }
      } catch (error) {
        // The tx is already mined, so a failed read is worth repeating.
        last = error instanceof Stop ? error.message : error?.name;
      }
      if (clock.now() >= deadline) stop(`the API did not show ${status} in time, last: ${last}`);
      await clock.sleep(POLL_MS);
    }
  }

  const cancelHint = (acceptDeadline) =>
    `the deadline is ${new Date(acceptDeadline * 1000).toISOString()}. After it the payer can call cancel(${state.bookingId}) on ${contract} to take the USDC back`;

  // The seller agent sends the accept; only the chain, read through the API, says it happened.
  async function sellerAccepts(acceptDeadline) {
    state.step = "accept";
    const giveUp = clock.now() + 2 * WAIT_MS;
    let last = "no answer";
    for (;;) {
      let answer;
      try {
        answer = await api(`/${state.bookingId}/seller`, {});
        last = answer.decision === "accepted" ? "accepted, not yet on chain" : "waiting";
      } catch (error) {
        last = error instanceof Stop ? error.message : error?.name;
      }
      if (answer?.decision === "refused") {
        stop(`the seller agent refused: ${reasons(answer.checks)}; ${cancelHint(acceptDeadline)}`);
      }
      const status = await api(`/${state.bookingId}`).then(
        (booking) => booking.status,
        () => undefined,
      );
      if (status === "accepted") break;
      if (clock.now() >= giveUp) {
        stop(`the booking was never accepted, last: ${last}; ${cancelHint(acceptDeadline)}`);
      }
      await clock.sleep(ASK_MS);
    }
    log("API status: accepted");
    log("the seller's accept was not sent by this run: it asked the seller agent over the API");
  }

  // Everything that can be checked without spending is checked first.
  state.step = "chain check";
  if ((await chain.chainId()) !== CHAIN_ID) {
    stop(`the RPC is not on Arbitrum Sepolia (chain ${CHAIN_ID})`);
  }
  state.step = "BOOKING_ADDRESS check";
  if (!(await chain.hasCode(contract))) {
    stop("BOOKING_ADDRESS has no contract on Arbitrum Sepolia");
  }
  state.step = "balance check";
  if ((await chain.ethBalance(chain.agent)) < AGENT_MIN_ETH) {
    stop("the agent needs at least 0.002 ETH");
  }
  if ((await chain.usdcBalance(chain.agent)) < AMOUNT) {
    stop(`the agent needs at least ${AMOUNT_USDC} USDC`);
  }
  if ((await chain.ethBalance(chain.seller)) < SELLER_MIN_ETH) {
    stop("the seller needs at least 0.0002 ETH");
  }
  state.step = "report check";
  parseReport(readReport());
  log("checks passed: chain, contract code, balances and report");

  state.step = "booking";
  const wanted = Math.floor(clock.now() / 1000) + AHEAD_S;
  const booking = await api("", {
    itemRef: ITEM,
    seller: chain.seller,
    amountUsdc: AMOUNT_USDC,
    serviceTime: wanted,
  });
  const { bookingId, termsHash, serviceTime, acceptDeadline, complaintWindow } = booking;
  if (!/^0x[0-9a-fA-F]{64}$/.test(bookingId)) stop("the API gave no valid booking id");
  if (serviceTime !== wanted || !(acceptDeadline <= serviceTime)) {
    stop("the API changed the booking's times");
  }
  // The evidence link is built on the same base, and it goes on chain for jurors to open.
  if (!booking.termsUri?.startsWith("https://")) {
    stop("the API's links are not https: set PUBLIC_API_URL on the server");
  }
  state.bookingId = expected.bookingId = bookingId;
  log(`booking id: ${bookingId}`);

  if (!ownSeller) {
    state.step = "seller agent check";
    // Nothing is offered yet, so a seller agent that is on answers waiting with its own address.
    const answer = await api(`/${bookingId}/seller`, {});
    if (!isAddress(answer.seller) || !isAddressEqual(answer.seller, chain.seller)) {
      stop("SELLER_ADDRESS is not the seller agent's address");
    }
  }

  await mined("approve", "agent", call(USDC, USDC_ABI, "approve", [contract, AMOUNT]));
  await mined(
    "offer",
    "agent",
    call(contract, BOOKING_ABI, "offer", [
      bookingId,
      chain.seller,
      AMOUNT,
      BigInt(serviceTime),
      BigInt(acceptDeadline),
      BigInt(complaintWindow),
      termsHash,
    ]),
  );
  await shows("offered");

  if (ownSeller) {
    state.step = "accept";
    if ((await chain.blockTime()) > acceptDeadline - ACCEPT_MARGIN_S) {
      stop(`too late to accept, so accept was not sent: ${cancelHint(acceptDeadline)}`);
    }
    log("demo: the seller's accept is sent with TEST_SELLER_KEY, not by a separate seller");
    await mined("accept", "seller", call(contract, BOOKING_ABI, "accept", [bookingId]));
    await shows("accepted");
  } else {
    await sellerAccepts(acceptDeadline);
  }

  state.step = "waiting for the service time";
  const target = serviceTime + PASSED_S;
  let now = await chain.blockTime();
  const seconds = Math.max(0, target - now);
  log(`waiting about ${seconds} s for the booked time to pass, nothing needs to be done`);
  const giveUp = clock.now() + seconds * 1000 + 5 * WAIT_MS;
  while (now < target) {
    if (clock.now() >= giveUp) {
      stop("the chain did not pass the booked time: the booking is accepted, with no dispute");
    }
    await clock.sleep(POLL_MS);
    // One failed read must not end a run that is already paid for.
    now = await chain.blockTime().catch(() => now);
  }

  state.step = "reading the report";
  const report = parseReport(readReport());
  const { action, reason } = decide(report, { serviceTime, now });
  log(`decision: ${action}, because ${reason}`);

  if (action === "release") {
    await mined("release", "agent", call(contract, BOOKING_ABI, "release", [bookingId]));
    await shows("released");
    log(`\nbooking id: ${bookingId}`);
    log("dispute id: none, the money was released to the seller");
    for (const line of sent) log(line);
    return;
  }

  state.step = "evidence";
  const claimText = claim(report, serviceTime, ownSeller);
  const expiresAt = Math.floor(clock.now() / 1000) + 120;
  const message = evidenceMessage({
    chainId: CHAIN_ID,
    contract,
    bookingId,
    evidenceHash: keccak256(stringToBytes(claimText)),
    expiresAt,
  });
  const signature = await signMessage({ message });
  const { evidenceUri } = await api(`/${bookingId}/evidence`, { text: claimText }, {
    "X-Evidence-Expires-At": String(expiresAt),
    "X-Evidence-Signature": signature,
  });
  const url = URL.canParse(evidenceUri) ? new URL(evidenceUri) : undefined;
  if (url?.protocol !== "https:") stop("evidenceUri is not an https link");
  if (!url.pathname.toLowerCase().endsWith(`/api/booking/${bookingId.toLowerCase()}/evidence`)) {
    stop("evidenceUri is not evidence of this booking");
  }
  expected.evidenceUri = evidenceUri;
  log(`evidenceUri: ${evidenceUri}`);

  state.step = "dispute";
  const { tx } = await api(`/${bookingId}/dispute`, { evidenceUri });
  log(
    `if the dispute is mined but the run stops, set TEST_PAYER_KEY to the agent's key and run: node backend/scripts/booking-testnet.mjs evidence ${bookingId} '${evidenceUri}'`,
  );
  await mined("dispute", "agent", {
    to: tx.to,
    data: tx.data,
    value: BigInt(tx.value),
    chainId: tx.chainId,
  });
  const { disputeId } = await shows("disputed");

  // At once: the evidence period is short.
  state.step = "submitEvidence";
  const text = await (await get(evidenceUri)).text();
  const id = BigInt(disputeId);
  expected.disputeId = id;
  expected.evidenceText = text;
  const receipt = await mined(
    "submitEvidence",
    "agent",
    call(EVIDENCE_MODULE, EVIDENCE_ABI, "submitEvidence", [id, text]),
  );
  // Jurors see only what the EvidenceModule emits.
  const emitted = parseEventLogs({
    abi: EVIDENCE_ABI,
    eventName: "Evidence",
    logs: receipt.logs,
  }).some(
    ({ address, args }) =>
      isAddressEqual(address, EVIDENCE_MODULE) &&
      args._arbitratorDisputeID === id &&
      args._evidence === text &&
      isAddressEqual(args._party, chain.agent),
  );
  if (!emitted) stop(`the receipt has no Evidence event for dispute ${disputeId}`);

  log(`\nbooking id: ${bookingId}`);
  log(`dispute id: ${disputeId}`);
  for (const line of sent) log(line);
  log(`watch: node backend/scripts/watch-dispute.mjs sepolia ${disputeId}`);
  if (ownSeller) {
    log(`seller's own statement: node backend/scripts/booking-testnet.mjs seller ${bookingId}`);
  }
}

/** `seller` is an account whose key this run holds, or only an address. */
export function viemChain({ agent, seller, transport }) {
  const reader = createPublicClient({ chain: arbitrumSepolia, transport });
  const wallet = (account) =>
    createWalletClient({ account, chain: arbitrumSepolia, transport });
  const wallets = { agent: wallet(agent), ...(seller.type && { seller: wallet(seller) }) };
  return {
    agent: agent.address,
    seller: seller.address,
    chainId: () => reader.getChainId(),
    hasCode: async (address) => Boolean(await reader.getCode({ address })),
    ethBalance: (address) => reader.getBalance({ address }),
    usdcBalance: (address) =>
      reader.readContract({
        address: USDC,
        abi: USDC_ABI,
        functionName: "balanceOf",
        args: [address],
      }),
    blockTime: async () => Number((await reader.getBlock()).timestamp),
    send: (role, tx) => wallets[role].sendTransaction(tx),
    receipt: (hash) => reader.waitForTransactionReceipt({ hash, timeout: WAIT_MS }),
  };
}

const realClock = { now: () => Date.now(), sleep: delay };

export async function main({
  args,
  env,
  fetch = globalThis.fetch,
  clock = realClock,
  makeChain = ({ agent, seller, rpcUrl }) =>
    viemChain({ agent, seller, transport: http(rpcUrl) }),
  readFile = (path) => readFileSync(path, "utf8"),
  log = console.log,
  logError = console.error,
}) {
  const state = { step: "settings" };
  try {
    const [reportFile, ...rest] = args;
    if (!reportFile || rest.length) {
      stop("usage: node --env-file=agent/.env agent/src/agent.mjs <reportFile>");
    }
    const setting = (name) => env[name] || stop(`${name} is not set`);
    const account = (name) => {
      const key = setting(name);
      try {
        return privateKeyToAccount(key);
      } catch {
        stop(`${name} is not a valid private key`);
      }
    };
    const apiUrl = setting("API_URL").replace(/\/+$/, "");
    const contract = setting("BOOKING_ADDRESS");
    if (!isAddress(contract)) stop("BOOKING_ADDRESS is not an address");
    const agent = account("AGENT_KEY");
    // Without the seller's key, the seller agent behind the API is asked to accept.
    const ownSeller = Boolean(env.TEST_SELLER_KEY);
    let seller;
    if (ownSeller) {
      seller = account("TEST_SELLER_KEY");
    } else {
      const address = setting("SELLER_ADDRESS");
      if (!isAddress(address)) stop("SELLER_ADDRESS is not an address");
      seller = { address };
    }
    if (isAddressEqual(agent.address, seller.address)) {
      const name = ownSeller ? "TEST_SELLER_KEY" : "SELLER_ADDRESS";
      stop(`AGENT_KEY and ${name} are the same account`);
    }
    const chain = makeChain({
      agent,
      seller,
      rpcUrl: env.ARBITRUM_SEPOLIA_RPC_URL || "https://sepolia-rollup.arbitrum.io/rpc",
    });
    const readReport = () => readFile(reportFile);
    await runAgent(
      {
        apiUrl,
        agentKey: env.AGENT_API_KEY,
        contract,
        chain,
        ownSeller,
        fetch,
        clock,
        readReport,
        signMessage: agent.signMessage,
        log,
      },
      state,
    );
    return 0;
  } catch (error) {
    const kind = [error?.name, error?.cause?.code].filter(Boolean).join(" ");
    logError(error instanceof Stop ? error.message : `FAIL at ${state.step}: ${kind}`);
    if (state.bookingId) logError(`nothing more is signed. booking id: ${state.bookingId}`);
    return 1;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(realpathSync(entry)).href) {
  process.exitCode = await main({ args: process.argv.slice(2), env: process.env });
}
