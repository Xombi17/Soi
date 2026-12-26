// Pays one quote on Optimism Sepolia through a live-mode API, then proves the settlement on chain.
//   node backend/scripts/pay-testnet.mjs
//   node backend/scripts/pay-testnet.mjs settle <orderId> <txHash>    finish a run that stopped; no key
// Settings: TREASURY_ADDRESS and TEST_PAYER_KEY; optional API_URL, OPTIMISM_SEPOLIA_RPC_URL,
// THB_AMOUNT, QR_PAYLOAD, AGENT_API_KEY. Output never holds a key or an RPC URL, so library error messages are not
// printed.
import { setTimeout as sleep } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

import {
  ContractFunctionRevertedError,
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
  recoverTypedDataAddress,
  toHex,
  zeroHash,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { optimismSepolia } from "viem/chains";

const USDC = "0x5fd84259d66Cd46123540766Be93DFE6D43130D7";
/** Fake: the same one as in smoke.sh. */
const DEMO_QR = "00020101021129370016A000000677010111011300660000000005802TH530376463048956";
const EXPLORER = "https://sepolia-optimism.etherscan.io/tx/";
const SETTLED = 3;
const MAX_TOKEN_AMOUNT = 5_000_000n;
const MIN_ETH = parseEther("0.0005");
const WAIT_MS = 60_000;
const POLL_MS = 2_000;
// Long enough for the RPC's nodes to catch up, short enough to leave the quote alive.
const LAG_MS = 10_000;
const REQUEST_MS = 30_000;
// One settle request can wait for two transactions.
const SETTLE_MS = 150_000;
// The public RPC refuses a log query over more blocks.
const LOG_RANGE = 10_000n;
// A payment sent this close to the expiry would likely be mined too late.
const EXPIRY_MARGIN_S = 10;

const USDC_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);
const TREASURY_ABI = parseAbi([
  "struct Quote { bytes32 orderId; address payer; bytes32 qrCommitment; uint256 thbSatang; uint256 tokenAmount; uint256 expiry; }",
  "struct Permit { uint256 deadline; uint8 v; bytes32 r; bytes32 s; }",
  "function payPromptPay(Quote q, bytes sig, Permit p)",
  "function usdc() view returns (address)",
  "function treasury() view returns (address)",
  "function quoteSigner() view returns (address)",
  "function orders(bytes32 orderId) view returns (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, uint8 status)",
  "event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment, uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt)",
  "event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt)",
  "event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash)",
  "error EnforcedPause()",
]);
// Revert reasons that are safe to print, from the contract and from USDC.
const REVERTS = [
  "EnforcedPause",
  "caller not payer",
  "order exists",
  "quote expired",
  "over cap",
  "zero amount",
  "zero thb",
  "bad signature",
  "ERC20: transfer amount exceeds balance",
  "ERC20: transfer amount exceeds allowance",
];

const USAGE = `usage: node backend/scripts/pay-testnet.mjs
       node backend/scripts/pay-testnet.mjs settle <orderId> <txHash>`;

/** A refusal whose message is safe to print. */
class Stop extends Error {}
function stop(message) {
  throw new Stop(message);
}

let step = "settings";
/** The command that finishes this run, once there is a payment to finish. */
let resume;

const setting = (name) => process.env[name] || stop(`${name} is not set`);

function payerAccount() {
  const key = setting("TEST_PAYER_KEY");
  try {
    return privateKeyToAccount(key);
  } catch {
    stop("TEST_PAYER_KEY is not a valid private key");
  }
}

function settings() {
  const contract = setting("TREASURY_ADDRESS");
  if (!isAddress(contract)) stop("TREASURY_ADDRESS is not an address");
  const apiUrl = (process.env.API_URL || "http://localhost:3001").replace(/\/+$/, "");
  if (!URL.canParse(apiUrl)) stop("API_URL is not a URL");
  const transport = http(process.env.OPTIMISM_SEPOLIA_RPC_URL || "https://sepolia.optimism.io");
  const reader = createPublicClient({ chain: optimismSepolia, transport });
  return { apiUrl, contract, transport, reader };
}

const read = ({ reader, contract }, functionName, args) =>
  reader.readContract({ address: contract, abi: TREASURY_ABI, functionName, args });

const usdcRead = ({ reader }, functionName, args) =>
  reader.readContract({ address: USDC, abi: USDC_ABI, functionName, args });

/** Nothing is spent, by the payer or the server's operator, before these pass. */
async function preflight(run) {
  step = "chain check";
  const chainId = await run.reader.getChainId();
  if (chainId !== optimismSepolia.id) {
    stop(`the RPC is on chain ${chainId}, not Optimism Sepolia (${optimismSepolia.id})`);
  }
  step = "TREASURY_ADDRESS check";
  if (!(await run.reader.getCode({ address: run.contract }))) {
    stop("TREASURY_ADDRESS has no contract on Optimism Sepolia");
  }
  if (!isAddressEqual(await read(run, "usdc"), USDC)) {
    stop("the contract at TREASURY_ADDRESS does not take Optimism Sepolia USDC");
  }

  step = "API health check";
  const res = await fetch(`${run.apiUrl}/api/health`, { signal: AbortSignal.timeout(REQUEST_MS) });
  const health = await res.json().catch(() => null);
  if (!health?.mode) stop(`the API's health route answered HTTP ${res.status} with no mode`);
  if (health.mode !== "live") stop("the API is not in live mode: set CHAIN_MODE=live on it");
  if (!res.ok || health.ok !== true) stop("the API is not healthy: its log says why");
  if (health.chain !== optimismSepolia.id) {
    stop(`the API is not on chain ${optimismSepolia.id}: set TREASURY_CHAIN_ID on it`);
  }
  if (!isAddress(health.contract) || !isAddressEqual(health.contract, run.contract)) {
    stop("the API uses another contract than TREASURY_ADDRESS");
  }
}

/** Without the key, which `settle` does not need. */
const resumeCommand = ({ contract }, orderId, hash) =>
  `TREASURY_ADDRESS=${contract} node backend/scripts/pay-testnet.mjs settle ${orderId} ${hash}`;

async function api({ apiUrl }, path, body, timeout = REQUEST_MS) {
  const key = process.env.AGENT_API_KEY;
  const res = await fetch(`${apiUrl}${path}`, {
    ...(body && {
      method: "POST",
      headers: { "content-type": "application/json", ...(key && { "x-agent-key": key }) },
      body: JSON.stringify(body),
    }),
    // fetch would carry x-agent-key along a redirect to another host.
    ...(key && { redirect: "error" }),
    signal: AbortSignal.timeout(timeout),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    const code = /^[A-Z_]+$/.test(json?.error?.code) ? ` ${json.error.code}` : "";
    stop(`the API answered HTTP ${res.status}${code}: its log says why`);
  }
  return json;
}

// The public RPC is load balanced: a node can answer from before a block that is already mined.
async function until(get, done = () => true, ms = WAIT_MS) {
  const deadline = Date.now() + ms;
  for (;;) {
    try {
      const value = await get();
      if (done(value) || Date.now() >= deadline) return value;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
    }
    await sleep(POLL_MS);
  }
}

const mined = (reader, hash) =>
  reader.waitForTransactionReceipt({ hash, checkReplacement: false, timeout: WAIT_MS });

const expiresSoon = (expiry) => Number(expiry) - Date.now() / 1000 < EXPIRY_MARGIN_S;

const EXPIRED =
  "the quote (120 s) expired before the payment was sent. Run the script again: " +
  "an approval already mined is used if it covers the new amount";

async function requestQuote(run, payer) {
  const thbAmount = process.env.THB_AMOUNT || "20";
  if (!/^\d+(\.\d{1,2})?$/.test(thbAmount)) stop("THB_AMOUNT is not an amount like 20 or 20.50");

  step = "quote";
  const { quote, signature } = await api(run, "/api/quote", {
    qrPayload: process.env.QR_PAYLOAD || DEMO_QR,
    thbAmount,
    payer: payer.address,
  });

  step = "quote check";
  if (!isAddress(quote.payer) || !isAddressEqual(quote.payer, payer.address)) {
    stop("the quote names another payer");
  }
  const message = {
    orderId: quote.orderId,
    payer: payer.address,
    qrCommitment: quote.qrCommitment,
    thbSatang: BigInt(quote.thbSatang),
    tokenAmount: BigInt(quote.tokenAmount),
    expiry: BigInt(quote.expiry),
  };
  if (message.tokenAmount <= 0n || message.tokenAmount > MAX_TOKEN_AMOUNT) {
    stop("the quote is not between 0 and 5 USDC");
  }
  if (expiresSoon(message.expiry)) stop("the quote's expiry is not in the future: check the clocks");
  // A server with the wrong key would otherwise only show when the payment reverts.
  const signer = await recoverTypedDataAddress({
    domain: {
      name: "PromptPayTreasury",
      version: "1",
      chainId: optimismSepolia.id,
      verifyingContract: run.contract,
    },
    types: { Quote: TREASURY_ABI.find((e) => e.name === "payPromptPay").inputs[0].components },
    primaryType: "Quote",
    message,
    signature,
  });
  if (!isAddressEqual(signer, await read(run, "quoteSigner"))) {
    stop("the quote is not signed by the contract's quoteSigner: check QUOTE_SIGNER_KEY");
  }
  return { message, signature };
}

async function pay() {
  const run = settings();
  const payer = payerAccount();
  const { contract, reader, transport } = run;
  const wallet = createWalletClient({ account: payer, chain: optimismSepolia, transport });
  console.log("Optimism Sepolia testnet: test USDC only. The THB payout is simulated.");
  console.log(`payer: ${payer.address}`);

  await preflight(run);
  step = "ETH balance check";
  if ((await reader.getBalance({ address: payer.address })) < MIN_ETH) {
    stop("the payer needs at least 0.0005 Optimism Sepolia ETH");
  }

  const { message, signature } = await requestQuote(run, payer);
  const { orderId, tokenAmount, expiry } = message;
  const amount = formatUnits(tokenAmount, 6);
  console.log(`order id: ${orderId}`);
  console.log(`quote: ${formatUnits(message.thbSatang, 2)} THB (simulated) for ${amount} USDC`);

  step = "USDC balance check";
  if ((await usdcRead(run, "balanceOf", [payer.address])) < tokenAmount) {
    stop(`the payer needs ${amount} test USDC: https://faucet.circle.com (OP Sepolia)`);
  }

  step = "approve";
  const allowed = () => usdcRead(run, "allowance", [payer.address, contract]);
  let approval;
  let nonce;
  if ((await allowed()) < tokenAmount) {
    nonce = await reader.getTransactionCount({ address: payer.address, blockTag: "pending" });
    approval = await wallet.writeContract({
      address: USDC,
      abi: USDC_ABI,
      functionName: "approve",
      args: [contract, tokenAmount],
      nonce,
    });
    console.log(`approve: ${EXPLORER}${approval}`);
    const receipt = await mined(reader, approval);
    if (receipt.status !== "success") stop("the approve reverted");
    await until(allowed, (value) => value >= tokenAmount);
    // Given, because a node that has not seen the approve would offer its nonce again.
    nonce += 1;
  }

  step = "payment";
  if (expiresSoon(expiry)) stop(EXPIRED);
  const call = {
    address: contract,
    abi: TREASURY_ABI,
    functionName: "payPromptPay",
    // An all-zero permit: the contract then uses the allowance.
    args: [message, signature, { deadline: 0n, v: 0, r: zeroHash, s: zeroHash }],
  };
  // Also a dry run: a payment that would revert is not sent.
  const gas = await until(
    () => reader.estimateContractGas({ ...call, account: payer }),
    undefined,
    LAG_MS,
  );
  if (expiresSoon(expiry)) stop(EXPIRED);
  const hash = await wallet.writeContract({ ...call, nonce, gas: (gas * 12n) / 10n });

  resume = resumeCommand(run, orderId, hash);
  console.log(`payment: ${EXPLORER}${hash}`);
  console.log(`if this run stops from here on, finish it with:\n  ${resume}`);
  console.log(
    "refunds open 60 s after payment: until the server starts processing, the payer can call " +
      "refund(orderId) on the contract",
  );
  const receipt = await mined(reader, hash);
  if (receipt.status !== "success") {
    resume = undefined;
    stop("the payment reverted, so no USDC moved. A quote lives 120 s: run the script again");
  }

  await settle(run, orderId, hash, { payer: payer.address, tokenAmount }, approval);
}

/** `expected` is what was quoted; a resumed run takes both values from the payment instead. */
async function settle(run, orderId, paymentHash, expected, approval) {
  step = "settle";
  const body = { orderId, txHash: paymentHash };
  const first = await api(run, "/api/settle", body, SETTLE_MS);
  if (first.status === "refunded") {
    resume = undefined;
    stop("the order was refunded: the USDC went back to the payer");
  }
  if (first.status !== "settled") {
    const status = /^[a-z]+$/.test(first.status) ? first.status : "unknown";
    stop(`settle answered status ${status}, not settled`);
  }
  const { receipt } = first;
  if (!/^DEMO-\d{4,}$/.test(receipt?.ref)) stop("settle gave no receipt with a DEMO- ref");
  console.log(`settled: ${receipt.ref}`);

  step = "second settle";
  const second = await api(run, "/api/settle", body, SETTLE_MS);
  if (second.status !== "settled" || second.receipt?.ref !== receipt.ref) {
    stop("settling again did not give the same ref");
  }

  step = "order route";
  const order = await api(run, `/api/order/${orderId}`);
  if (order.status !== "settled" || !isDeepStrictEqual(order.receipt, receipt)) {
    stop("GET /api/order does not give the same receipt");
  }

  const proof = await prove(run, orderId, paymentHash, receipt, expected);
  resume = undefined;

  console.log("\nProven on Optimism Sepolia (testnet, test USDC only).");
  console.log("The THB payout is SIMULATED: no money was sent.");
  console.log(`order id: ${orderId}`);
  console.log(`receipt ref: ${receipt.ref}`);
  console.log(`amount: ${proof.amount} USDC, moved to the treasury wallet ${proof.wallet}`);
  if (approval) console.log(`approve: ${EXPLORER}${approval}`);
  console.log(`PaymentReceived: ${EXPLORER}${paymentHash}`);
  console.log(`ProcessingStarted: ${EXPLORER}${proof.processingHash}`);
  console.log(`Settled: ${EXPLORER}${proof.settledHash}`);
}

async function prove(run, orderId, paymentHash, receipt, expected) {
  const { contract, reader } = run;
  const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

  step = "payment receipt";
  const payment = await until(() => reader.getTransactionReceipt({ hash: paymentHash }));
  const paid = parseEventLogs({
    abi: TREASURY_ABI,
    eventName: "PaymentReceived",
    logs: payment.logs,
  }).filter((log) => isAddressEqual(log.address, contract) && same(log.args.orderId, orderId));
  if (payment.status !== "success" || paid.length !== 1) {
    stop("that transaction is not this order's payment");
  }
  const { payer, tokenAmount } = expected ?? paid[0].args;

  step = "orders() check";
  const [onPayer, onAmount, , , status] = await until(
    () => read(run, "orders", [orderId]),
    (value) => value[4] === SETTLED,
  );
  if (status !== SETTLED) stop(`orders() has status ${status}, not ${SETTLED} (Settled)`);
  if (!isAddressEqual(onPayer, payer) || onAmount !== tokenAmount) {
    stop("orders() has another payer or amount");
  }

  step = "event check";
  const logsOf = async (eventName) => {
    const latest = await reader.getBlockNumber({ cacheTime: 0 });
    const logs = [];
    for (let from = payment.blockNumber; from <= latest; from += LOG_RANGE) {
      const end = from + LOG_RANGE - 1n;
      logs.push(
        ...(await reader.getContractEvents({
          address: contract,
          abi: TREASURY_ABI,
          eventName,
          args: { orderId },
          fromBlock: from,
          toBlock: end < latest ? end : latest,
        })),
      );
    }
    return logs;
  };
  const once = async (eventName) => {
    const logs = await until(
      () => logsOf(eventName),
      (found) => found.length > 0,
    );
    if (logs.length !== 1) stop(`${logs.length} ${eventName} events for this order, not 1`);
    return logs[0];
  };
  const received = await once("PaymentReceived");
  const processing = await once("ProcessingStarted");
  const settled = await once("Settled");
  if (!same(received.transactionHash, paymentHash)) {
    stop("PaymentReceived is in another transaction");
  }

  step = "receipt check";
  if (!same(receipt.txHash, paymentHash)) stop("the receipt names another payment transaction");
  if (!same(receipt.transRefHash, keccak256(toHex(receipt.ref)))) {
    stop("the receipt's transRefHash is not the hash of its ref");
  }
  if (!same(settled.args.transRefHash, receipt.transRefHash)) {
    stop("Settled has another transRefHash than the receipt");
  }

  step = "treasury transfer check";
  const wallet = await read(run, "treasury");
  if (!isAddressEqual(settled.args.treasury, wallet) || settled.args.tokenAmount !== tokenAmount) {
    stop("Settled names another treasury wallet or amount");
  }
  const tx = await until(() => reader.getTransactionReceipt({ hash: settled.transactionHash }));
  const moved = parseEventLogs({ abi: USDC_ABI, eventName: "Transfer", logs: tx.logs }).filter(
    ({ address, args }) =>
      isAddressEqual(address, USDC) &&
      isAddressEqual(args.from, contract) &&
      isAddressEqual(args.to, wallet),
  );
  if (moved.reduce((sum, log) => sum + log.args.value, 0n) !== tokenAmount) {
    stop("the Settled transaction does not move the amount to the treasury wallet");
  }

  return {
    amount: formatUnits(tokenAmount, 6),
    wallet,
    processingHash: processing.transactionHash,
    settledHash: settled.transactionHash,
  };
}

async function resumed(orderId, paymentHash) {
  const run = settings();
  console.log("Optimism Sepolia testnet: test USDC only. The THB payout is simulated.");
  await preflight(run);
  resume = resumeCommand(run, orderId, paymentHash);
  await settle(run, orderId, paymentHash);
}

const [mode, orderId = "", txHash = "", ...rest] = process.argv.slice(2);
const isBytes32 = (value) => /^0x[0-9a-fA-F]{64}$/.test(value);

try {
  if (mode === undefined) await pay();
  else if (mode === "settle" && isBytes32(orderId) && isBytes32(txHash) && !rest.length) {
    await resumed(orderId.toLowerCase(), txHash.toLowerCase());
  } else stop(USAGE);
} catch (error) {
  const reverted = error?.walk?.((e) => e instanceof ContractFunctionRevertedError);
  const reason = reverted?.data?.errorName === "Error" ? reverted.reason : reverted?.data?.errorName;
  const kind = [error?.name, error?.cause?.code, REVERTS.includes(reason) && `(${reason})`]
    .filter(Boolean)
    .join(" ");
  console.error(`FAIL at ${step}: ${error instanceof Stop ? error.message : kind}`);
  if (resume) {
    console.error(`to finish this payment later:\n  ${resume}`);
  }
  process.exitCode = 1;
}
