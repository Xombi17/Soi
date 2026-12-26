export const QUICK_PAY_STATUSES = ["None", "Paid", "Processing", "Settled", "Refunded"];
export const BOOKING_STATUSES = ["None", "Offered", "Accepted", "Released", "Disputed", "Ruled", "Refunded"];

export const CHAINS = {
  quickPay: {
    key: "quickPay",
    flow: "Quick Pay",
    chainName: "Optimism Sepolia",
    chainId: 11155420,
    rpcs: ["https://sepolia.optimism.io", "https://optimism-sepolia-rpc.publicnode.com"],
    contract: "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0",
    deployBlock: 53236130,
    // About ten minutes of blocks, refetched on every poll.
    overlapBlocks: 300,
    // sepolia.optimism.io refuses a log query over 10,000 blocks, which is under six hours of this chain.
    logRange: 9_000,
    usdc: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    explorer: "https://sepolia-optimism.etherscan.io",
    topics: {
      payment: "0x1b47d042c84e17d8397f97efaae739fe99ac1c00877e9c778fa41d5385f51bdc",
      processing: "0x66244e4756084fe413a0b9e424f8adc21c852a451484f634f6be35c9f5a74cc3",
      settled: "0x21de41055b4c56c0b51e97a1bb6664ad4f3cab9b004c525ca3865e71cc039418",
      refunded: "0x684124fe07c7e7d736370cfbc8905ea5ae8cc20708f029683464a4d4e8e0631e",
    },
    selectors: {
      quoteSigner: "0xf413bdb3",
      operator: "0x570ca735",
      treasury: "0x61d027b3",
      refundDelay: "0x3e602b4c",
      processingTimeout: "0x7b48eed8",
      usdc: "0x3e413bee",
    },
    expected: {
      quoteSigner: "0x0b0d130f8123856c1bc69e4c8219f51af74779bf",
      operator: "0xf9492b2a471fe73137e5a44431003be47e3ca670",
      treasury: "0xe1e4c4c2e05d601e3601d6f1b1f0ff8049d8113e",
      usdc: "0x5fd84259d66cd46123540766be93dfe6d43130d7",
      refundDelay: 60n,
      processingTimeout: 600n,
    },
  },
  booking: {
    key: "booking",
    flow: "Protected Booking",
    chainName: "Arbitrum Sepolia",
    chainId: 421614,
    rpcs: ["https://sepolia-rollup.arbitrum.io/rpc", "https://arbitrum-sepolia-rpc.publicnode.com"],
    contract: "0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e",
    deployBlock: 341183149,
    overlapBlocks: 2400,
    // The publicnode backup refuses more than 50,000 blocks, about three and a half hours of this chain.
    logRange: 45_000,
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    explorer: "https://sepolia.arbiscan.io",
    topics: {
      status: "0x41531607ec9cfe2e3d7c53d2ff045850f0753985cf625c899e955706f2ab28a5",
      ruled: "0x3e13740a864db03fd0cd13d0eaa5e2ce635a3e5b6b4a5d72eee41d167dd084b5",
      dispute: "0xee1017dcbefba87397fcdaab31f187328533572b6a5568177fa2eb64026003b6",
    },
    selectors: {
      arbitrator: "0x6cc6cde1",
      courtId: "0x774ea783",
      minJurors: "0x738578c6",
      templateId: "0x7aa77f29",
      extraData: "0x609d3334",
      usdc: "0x3e413bee",
      maxAmount: "0xd40dc870",
      bookings: "0xbbacc187",
      disputeToBooking: "0x90bfa13d",
      // KlerosCore views, called on config.arbitrator.
      disputes: "0x564a565d",
      currentRuling: "0x1c3db16d",
    },
    expected: {
      arbitrator: "0xe8442307d36e9bf6ab27f1a009f95ce8e11c3479",
      usdc: "0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d",
      courtId: 8n,
      minJurors: 3n,
      templateId: 216n,
      kit: 1,
      maxAmount: 5000000n,
    },
  },
};

// Catches anything the overlap missed.
const FULL_LOAD_EVERY_MS = 5 * 60 * 1000;

function hexQty(value) {
  return "0x" + BigInt(value).toString(16);
}

function padUint(value) {
  return BigInt(value).toString(16).padStart(64, "0");
}

function word(data, index) {
  const clean = (data || "0x").slice(2);
  return clean.slice(index * 64, index * 64 + 64).padEnd(64, "0");
}

function wordBig(data, index) {
  return BigInt("0x" + word(data, index));
}


function asAddressResult(data) {
  if (!data || data === "0x" || data.length < 66) return null;
  return ("0x" + data.slice(-40)).toLowerCase();
}

function asUintResult(data) {
  if (!data || data === "0x") return null;
  return BigInt(data);
}

function asBytesResult(data) {
  if (!data || data.length < 2 + 128) return null;
  const hex = data.slice(2);
  const length = Number(BigInt("0x" + hex.slice(64, 128)));
  return "0x" + hex.slice(128, 128 + length * 2);
}

export function decodeExtraData(hex) {
  if (!hex) return null;
  const raw = hex.slice(2);
  const result = { raw: hex, bytes: raw.length / 2, courtId: null, minJurors: null, kit: null };
  if (raw.length === 192) {
    result.courtId = Number(BigInt("0x" + raw.slice(0, 64)));
    result.minJurors = Number(BigInt("0x" + raw.slice(64, 128)));
    result.kit = Number(BigInt("0x" + raw.slice(128, 192)));
  }
  return result;
}

let rpcSequence = 0;

export async function rpcCall(rpcUrl, method, params = [], timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcSequence, method, params }),
      signal: controller.signal,
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status} ${text.slice(0, 160)}`);
    const body = JSON.parse(text);
    if (body.error) throw new Error(body.error.message || JSON.stringify(body.error));
    return body.result;
  } finally {
    clearTimeout(timer);
  }
}

async function ethCall(url, to, data) {
  return rpcCall(url, "eth_call", [{ to, data }, "latest"]);
}

export function formatUnits(raw, decimals) {
  const value = BigInt(raw);
  const base = 10n ** BigInt(decimals);
  const fraction = (value % base).toString().padStart(decimals, "0");
  return `${value / base}.${fraction.replace(/0+$/, "").padEnd(2, "0")}`;
}

// Two decimals, without ever showing a real amount as nothing.
export function usdcText(raw) {
  const cents = (BigInt(raw) + 5000n) / 10000n;
  return cents === 0n && BigInt(raw) > 0n ? "less than 0.01 USDC" : `${formatUnits(cents, 2)} USDC`;
}

export const bahtText = (satang) => `${formatUnits(satang, 2).replace(/\.00$/, "")} baht`;

function sortLogs(logs) {
  return [...logs].sort(
    (a, b) => Number(a.blockNumber) - Number(b.blockNumber) || Number(a.logIndex) - Number(b.logIndex),
  );
}

// Fetches the record for this id, creating it, and notes the step this log took it to.
function advance(records, id, status, log, blank) {
  let record = records.get(id);
  if (!record) records.set(id, (record = { ...blank(id), history: [] }));
  record.status = status;
  record.history.push({ status, txHash: log.transactionHash });
  record.positionKey = Number(log.blockNumber) * 100000 + Number(log.logIndex);
  return record;
}

function summarise(records, size) {
  const list = [...records.values()].sort((a, b) => b.positionKey - a.positionKey);
  const statusCounts = new Array(size).fill(0);
  for (const record of list) if (statusCounts[record.status] !== undefined) statusCounts[record.status]++;
  return { list, statusCounts };
}

export function parseQuickPayLogs(chain, logs) {
  const orders = new Map();
  const transitions = { pay: false, mark: false, settle: false, refundFromPaid: false, refundFromProcessing: false };
  const blank = (orderId) => ({ orderId, thbSatang: null, tokenAmount: null });

  for (const log of sortLogs(logs)) {
    const topic = log.topics[0].toLowerCase();
    const orderId = log.topics[1]?.toLowerCase();
    if (topic === chain.topics.payment) {
      const order = advance(orders, orderId, 1, log, blank);
      order.thbSatang = wordBig(log.data, 1);
      order.tokenAmount = wordBig(log.data, 2);
      transitions.pay = true;
    } else if (topic === chain.topics.processing) {
      advance(orders, orderId, 2, log, blank);
      transitions.mark = true;
    } else if (topic === chain.topics.settled) {
      advance(orders, orderId, 3, log, blank).tokenAmount = wordBig(log.data, 0);
      transitions.settle = true;
    } else if (topic === chain.topics.refunded) {
      const fromProcessing = orders.get(orderId)?.status === 2;
      advance(orders, orderId, 4, log, blank).tokenAmount = wordBig(log.data, 0);
      transitions[fromProcessing ? "refundFromProcessing" : "refundFromPaid"] = true;
    }
  }

  const { list, statusCounts } = summarise(orders, QUICK_PAY_STATUSES.length);
  return { orders: list, transitions, statusCounts };
}

export function parseBookingLogs(chain, logs) {
  const bookings = new Map();
  const disputes = [];
  const transitions = { accept: false, release: false, cancel: false, dispute: false, rule: false };
  const seenBy = { 2: "accept", 3: "release", 4: "dispute", 5: "rule", 6: "cancel" };
  const blank = (bookingId) => ({ bookingId, amount: null, disputeId: null, ruling: null, sellerPaid: null, payerPaid: null });

  for (const log of sortLogs(logs)) {
    const topic = log.topics[0].toLowerCase();
    if (topic === chain.topics.status) {
      const status = Number(wordBig(log.data, 0));
      advance(bookings, log.topics[1].toLowerCase(), status, log, blank);
      if (seenBy[status]) transitions[seenBy[status]] = true;
    } else if (topic === chain.topics.ruled) {
      const booking = bookings.get(log.topics[1].toLowerCase());
      if (!booking) continue;
      booking.ruling = Number(wordBig(log.data, 0));
      booking.sellerPaid = wordBig(log.data, 1);
      booking.payerPaid = wordBig(log.data, 2);
      booking.ruledTxHash = log.transactionHash;
    } else if (topic === chain.topics.dispute) {
      disputes.push({ disputeId: Number(BigInt(log.topics[2])), txHash: log.transactionHash, bookingId: null });
    }
  }

  // dispute() emits the status change and DisputeRequest in one transaction, so no extra call is needed to link them.
  for (const dispute of disputes) {
    const booking = [...bookings.values()].find((item) =>
      item.history.some((step) => step.status === 4 && step.txHash === dispute.txHash));
    if (!booking) continue;
    dispute.bookingId = booking.bookingId;
    booking.disputeId = dispute.disputeId;
  }

  const { list, statusCounts } = summarise(bookings, BOOKING_STATUSES.length);
  return { bookings: list, disputes: disputes.sort((a, b) => b.disputeId - a.disputeId), transitions, statusCounts };
}

// A record whose first step is not the opening one means an earlier log is missing.
const missingOrigin = (parsed) => (parsed.orders ?? parsed.bookings).some((record) => record.history[0].status !== 1);

// A public RPC can report a head from a node ahead of the one that answers eth_getLogs, so a log can turn up late.
async function loadLogs(chain, url, parse, previous) {
  const head = Number(BigInt(await rpcCall(url, "eth_blockNumber")));
  const fetchRange = async (first) => {
    const parts = [];
    for (let from = first; from <= head; from += chain.logRange) {
      const to = Math.min(head, from + chain.logRange - 1);
      parts.push(rpcCall(url, "eth_getLogs", [{ address: chain.contract, fromBlock: hexQty(from), toBlock: hexQty(to) }]));
    }
    return (await Promise.all(parts)).flat();
  };

  // Logs from another provider are never merged in.
  if (previous && previous.rpcUrl === url && head >= previous.blockNumber && Date.now() - previous.fullAt < FULL_LOAD_EVERY_MS) {
    const from = Math.max(chain.deployBlock, previous.blockNumber - chain.overlapBlocks);
    const fresh = await fetchRange(from);
    const logs = [...previous.logs.filter((log) => Number(log.blockNumber) < from), ...fresh];
    const parsed = parse(chain, logs);
    if (!missingOrigin(parsed)) return { blockNumber: head, logs, parsed, fullAt: previous.fullAt };
  }
  const logs = await fetchRange(chain.deployBlock);
  return { blockNumber: head, logs, parsed: parse(chain, logs), fullAt: Date.now() };
}

// The whole load is retried on the next provider, so one snapshot comes from one provider.
async function withFallback(chain, load) {
  let failure;
  for (const url of chain.rpcs) {
    try {
      const data = await load(url);
      return { chain, rpcUrl: url, backup: url !== chain.rpcs[0], ...data, fetchedAt: Date.now() };
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
}

export function loadQuickPay(chain = CHAINS.quickPay, previous = null, { full = false } = {}) {
  return withFallback(chain, async (url) => {
    const names = ["quoteSigner", "operator", "treasury", "refundDelay", "processingTimeout", "usdc"];
    const [{ blockNumber, logs, fullAt, parsed }, ...raw] = await Promise.all([
      loadLogs(chain, url, parseQuickPayLogs, full ? null : previous),
      ...names.map((name) => ethCall(url, chain.contract, chain.selectors[name])),
    ]);
    const config = {
      quoteSigner: asAddressResult(raw[0]),
      operator: asAddressResult(raw[1]),
      treasury: asAddressResult(raw[2]),
      refundDelay: asUintResult(raw[3]),
      processingTimeout: asUintResult(raw[4]),
      usdc: asAddressResult(raw[5]),
    };
    return { blockNumber, logs, fullAt, config, ...parsed };
  });
}

export function decodeCourtStatus(disputeData, rulingData) {
  if (!disputeData || disputeData.length < 2 + 5 * 64 || !rulingData || rulingData.length < 2 + 3 * 64) return null;
  return {
    courtId: Number(wordBig(disputeData, 0)),
    period: Number(wordBig(disputeData, 2)),
    ruled: wordBig(disputeData, 3) === 1n,
    lastPeriodChange: Number(wordBig(disputeData, 4)),
    ruling: Number(wordBig(rulingData, 0)),
    tied: wordBig(rulingData, 1) === 1n,
  };
}

export const DISPUTE_PERIODS = ["Evidence", "Commit", "Vote", "Appeal", "Execution"];

const lowerFirst = (text) => text[0].toLowerCase() + text.slice(1);
const outcome = (ruling) => ["Seller", "Seller", "Payer", "Split"][ruling];

// What a dispute means right now. A ruling is final only once it has been executed.
export function disputeNow(court, booking) {
  const final = court?.ruled ? court.ruling : booking?.status === 5 ? booking.ruling : null;
  if (final !== null && final !== undefined) {
    const paid = ["No jury decision, seller was paid", "Seller was paid", "Payer was refunded", "Split between both"][final];
    return paid ?? "Decided, unrecognised ruling";
  }
  if (!court) return "Status unavailable";
  if (court.period < 3) {
    return ["Waiting for evidence", "Jurors are voting", "Jurors are revealing votes"][court.period] ?? "Status unavailable";
  }
  if (court.period > 4) return "Status unavailable";
  const next = court.period === 3 ? "can be appealed" : "not executed yet";
  if (court.tied) return `Tied, ${next}`;
  const would = {
    Seller: court.ruling === 0 ? "No jury decision so far, seller would be paid" : "Seller would be paid",
    Payer: "Payer would be refunded",
    Split: "Would be split",
  }[outcome(court.ruling)];
  return would ? `${would}, ${next}` : "Status unavailable";
}

// The one sentence a presenter reads out about the newest record.
export function latestSentence(flow, record, court = null) {
  if (flow === "quickPay") {
    const usdc = record.tokenAmount === null ? "USDC" : usdcText(record.tokenAmount);
    if (record.status === 4) return `${usdc[0].toUpperCase()}${usdc.slice(1)} went back to the payer.`;
    const state = { 1: "Waiting for the payout.", 2: "Payout has started.", 3: "Settled." }[record.status] ?? "State unknown.";
    const paid = record.thbSatang === null ? `Paid with ${usdc}.` : `${bahtText(record.thbSatang)}, paid with ${usdc}.`;
    return `${paid} ${state}`;
  }

  const subject = record.amount === null ? "A booking." : `${usdcText(record.amount).replace(/^less/, "Less")} booking.`;
  const id = record.disputeId;
  const dispute = id === null ? "dispute" : `dispute ${id}`;
  let state;
  if (record.status === 4) {
    const now = disputeNow(court, record);
    state = now === "Status unavailable" ? `In ${dispute}.` : `In ${dispute}: ${lowerFirst(now)}.`;
  } else if (record.status === 5) {
    const got = { 0: "the seller was paid", 1: "the seller was paid", 2: "the payer was refunded", 3: "it was split between both" }[record.ruling];
    if (!got) state = `The ${dispute} is over.`;
    else if (record.ruling === 0) state = `No jury decision in ${dispute}: ${got}.`;
    else state = `Jurors decided in ${dispute}: ${got}.`;
  } else {
    state = {
      1: "Waiting for the seller to accept.",
      2: "The seller accepted it.",
      3: "The seller was paid.",
      6: "The payer got it back.",
    }[record.status] ?? "State unknown.";
  }
  return `${subject} ${state}`;
}

export function loadBooking(chain = CHAINS.booking, previous = null, { full = false } = {}) {
  return withFallback(chain, async (url) => {
    const names = ["arbitrator", "courtId", "minJurors", "templateId", "extraData", "usdc", "maxAmount"];
    const [{ blockNumber, logs, fullAt, parsed }, ...raw] = await Promise.all([
      loadLogs(chain, url, parseBookingLogs, full ? null : previous),
      ...names.map((name) => ethCall(url, chain.contract, chain.selectors[name])),
    ]);
    const config = {
      arbitrator: asAddressResult(raw[0]),
      courtId: asUintResult(raw[1]),
      minJurors: asUintResult(raw[2]),
      templateId: asUintResult(raw[3]),
      extraData: decodeExtraData(asBytesResult(raw[4])),
      usdc: asAddressResult(raw[5]),
      maxAmount: asUintResult(raw[6]),
    };

    await Promise.all([
      ...parsed.disputes.map(async (dispute) => {
        const id = padUint(dispute.disputeId);
        if (!dispute.bookingId) {
          try {
            const bookingId = "0x" + word(await ethCall(url, chain.contract, chain.selectors.disputeToBooking + id), 0);
            if (!/^0x0+$/.test(bookingId)) {
              dispute.bookingId = bookingId.toLowerCase();
              const booking = parsed.bookings.find((item) => item.bookingId === dispute.bookingId);
              if (booking) booking.disputeId = dispute.disputeId;
            }
          } catch {
            // The dispute is still listed from its log.
          }
        }
        try {
          const [status, ruling] = await Promise.all([
            ethCall(url, config.arbitrator, chain.selectors.disputes + id),
            ethCall(url, config.arbitrator, chain.selectors.currentRuling + id),
          ]);
          dispute.court = decodeCourtStatus(status, ruling);
        } catch {
          dispute.court = null;
        }
      }),
      ...parsed.bookings.slice(0, 10).map(async (booking) => {
        try {
          const detail = await ethCall(url, chain.contract, chain.selectors.bookings + booking.bookingId.slice(2));
          booking.amount = wordBig(detail, 2);
          if (wordBig(detail, 7) !== 0n) booking.disputeId = Number(wordBig(detail, 7));
        } catch {
          // Log-derived fields stay usable if a per-booking call fails.
        }
      }),
    ]);

    return { blockNumber, logs, fullAt, config, ...parsed };
  });
}

export async function loadAll() {
  const [quickPay, booking] = await Promise.all([loadQuickPay(), loadBooking()]);
  return { quickPay, booking };
}
