export const QUICK_PAY_STATUSES = ["None", "Paid", "Processing", "Settled", "Refunded"];
export const BOOKING_STATUSES = ["None", "Offered", "Accepted", "Released", "Disputed", "Ruled", "Refunded"];

export const CHAINS = {
  quickPay: {
    key: "quickPay",
    flow: "Quick Pay",
    chainName: "Optimism Sepolia",
    chainId: 11155420,
    rpc: "https://sepolia.optimism.io",
    contract: "0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0",
    deployBlock: 53236130,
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
    rpc: "https://sepolia-rollup.arbitrum.io/rpc",
    contract: "0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e",
    deployBlock: 341183149,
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
    },
    expected: {
      arbitrator: "0xe8442307d36e9bf6ab27f1a009f95ce8e11c3479",
      usdc: "0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d",
      courtId: 8n,
      minJurors: 3n,
      templateId: 216n,
      maxAmount: 5000000n,
    },
  },
};

const BLOCK_TIME_CACHE = new Map();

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

function wordAddress(data, index) {
  return ("0x" + word(data, index).slice(24)).toLowerCase();
}

function topicAddress(topic) {
  return ("0x" + topic.slice(-40)).toLowerCase();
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

function decodeBookingsResult(data) {
  return {
    payer: wordAddress(data, 0),
    seller: wordAddress(data, 1),
    amount: wordBig(data, 2),
    serviceTime: Number(wordBig(data, 3)),
    acceptDeadline: Number(wordBig(data, 4)),
    complaintWindow: Number(wordBig(data, 5)),
    termsHash: "0x" + word(data, 6),
    disputeId: wordBig(data, 7),
    ruling: wordBig(data, 8),
    status: Number(wordBig(data, 9)),
  };
}

let rpcSequence = 0;

export async function rpcCall(rpcUrl, method, params = [], timeoutMs = 15000) {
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

async function ethCall(chain, data) {
  return rpcCall(chain.rpc, "eth_call", [{ to: chain.contract, data }, "latest"]);
}

function sortLogs(logs) {
  return [...logs].sort((a, b) => {
    const byBlock = Number(BigInt(a.blockNumber)) - Number(BigInt(b.blockNumber));
    if (byBlock !== 0) return byBlock;
    return Number(BigInt(a.logIndex)) - Number(BigInt(b.logIndex));
  });
}

export function parseQuickPayLogs(chain, logs) {
  const orders = new Map();
  const events = [];
  const reached = { quote: false, paid: false, processing: false, settled: false, refunded: false };
  const transitions = { pay: false, mark: false, settle: false, refundFromPaid: false, refundFromProcessing: false };

  for (const log of sortLogs(logs)) {
    const blockNumber = Number(BigInt(log.blockNumber));
    const logIndex = Number(BigInt(log.logIndex));
    const positionKey = blockNumber * 100000 + logIndex;
    const txHash = log.transactionHash;
    const base = {
      flowKey: "quickPay",
      flow: "Quick Pay",
      chain: chain.chainName,
      blockNumber,
      logIndex,
      positionKey,
      txHash,
    };

    const touch = (orderId) => {
      let order = orders.get(orderId);
      if (!order) {
        order = {
          orderId,
          payer: null,
          qrCommitment: null,
          thbSatang: 0n,
          tokenAmount: 0n,
          refundableAt: null,
          processingAt: null,
          treasury: null,
          transRefHash: null,
          caller: null,
          status: 0,
          history: [],
          lastEvent: "PaymentReceived",
          lastBlock: blockNumber,
          lastTxHash: txHash,
          positionKey,
        };
        orders.set(orderId, order);
      }
      return order;
    };

    if (log.topics[0].toLowerCase() === chain.topics.payment) {
      const orderId = log.topics[1].toLowerCase();
      const payer = topicAddress(log.topics[2]);
      const order = touch(orderId);
      order.payer = payer;
      order.qrCommitment = "0x" + word(log.data, 0);
      order.thbSatang = wordBig(log.data, 1);
      order.tokenAmount = wordBig(log.data, 2);
      order.refundableAt = Number(wordBig(log.data, 3));
      order.status = 1;
      order.lastEvent = "PaymentReceived";
      order.lastBlock = blockNumber;
      order.lastTxHash = txHash;
      order.positionKey = positionKey;
      order.history.push({ type: "payment", status: 1, blockNumber, txHash });
      reached.quote = true;
      reached.paid = true;
      transitions.pay = true;
      events.push({
        ...base,
        type: "payment",
        label: "Payment received",
        orderId,
        payer,
        tokenAmount: order.tokenAmount,
        thbSatang: order.thbSatang,
      });
    } else if (log.topics[0].toLowerCase() === chain.topics.processing) {
      const orderId = log.topics[1].toLowerCase();
      const order = touch(orderId);
      order.processingAt = Number(wordBig(log.data, 0));
      order.status = 2;
      order.lastEvent = "ProcessingStarted";
      order.lastBlock = blockNumber;
      order.lastTxHash = txHash;
      order.positionKey = positionKey;
      order.history.push({ type: "processing", status: 2, blockNumber, txHash });
      reached.processing = true;
      transitions.mark = true;
      events.push({ ...base, type: "processing", label: "Processing started", orderId });
    } else if (log.topics[0].toLowerCase() === chain.topics.settled) {
      const orderId = log.topics[1].toLowerCase();
      const order = touch(orderId);
      order.treasury = topicAddress(log.topics[2]);
      order.tokenAmount = wordBig(log.data, 0);
      order.transRefHash = "0x" + word(log.data, 1);
      order.status = 3;
      order.lastEvent = "Settled";
      order.lastBlock = blockNumber;
      order.lastTxHash = txHash;
      order.positionKey = positionKey;
      order.history.push({ type: "settled", status: 3, blockNumber, txHash });
      reached.settled = true;
      transitions.settle = true;
      events.push({
        ...base,
        type: "settled",
        label: "Settlement recorded",
        orderId,
        treasury: order.treasury,
        tokenAmount: order.tokenAmount,
        transRefHash: order.transRefHash,
      });
    } else if (log.topics[0].toLowerCase() === chain.topics.refunded) {
      const orderId = log.topics[1].toLowerCase();
      const order = touch(orderId);
      const previousStatus = order.status;
      order.caller = wordAddress(log.data, 1);
      order.tokenAmount = wordBig(log.data, 0);
      order.status = 4;
      order.lastEvent = "Refunded";
      order.lastBlock = blockNumber;
      order.lastTxHash = txHash;
      order.positionKey = positionKey;
      order.history.push({ type: "refunded", status: 4, blockNumber, txHash });
      reached.refunded = true;
      if (previousStatus === 2) transitions.refundFromProcessing = true;
      else transitions.refundFromPaid = true;
      events.push({ ...base, type: "refunded", label: "Refunded", orderId, tokenAmount: order.tokenAmount });
    }
  }

  const orderList = [...orders.values()].sort((a, b) => b.positionKey - a.positionKey);
  const statusCounts = [0, 0, 0, 0, 0];
  for (const order of orderList) {
    if (statusCounts[order.status] !== undefined) statusCounts[order.status]++;
  }
  const latest = orderList[0] || null;
  return {
    orders: orderList,
    events,
    reached,
    transitions,
    statusCounts,
    latestOrder: latest,
    latestStatus: latest ? latest.status : 0,
  };
}

export function parseBookingLogs(chain, logs) {
  const bookings = new Map();
  const disputes = [];
  const events = [];
  const reached = { offered: false, accepted: false, released: false, disputed: false, ruled: false, refunded: false };
  const transitions = { accept: false, release: false, cancel: false, dispute: false, rule: false };

  for (const log of sortLogs(logs)) {
    const blockNumber = Number(BigInt(log.blockNumber));
    const logIndex = Number(BigInt(log.logIndex));
    const positionKey = blockNumber * 100000 + logIndex;
    const txHash = log.transactionHash;
    const base = {
      flowKey: "booking",
      flow: "Protected Booking",
      chain: chain.chainName,
      blockNumber,
      logIndex,
      positionKey,
      txHash,
    };

    const touch = (bookingId) => {
      let booking = bookings.get(bookingId);
      if (!booking) {
        booking = {
          bookingId,
          payer: null,
          seller: null,
          amount: null,
          serviceTime: null,
          acceptDeadline: null,
          complaintWindow: null,
          termsHash: null,
          disputeId: null,
          ruling: null,
          sellerPaid: null,
          payerPaid: null,
          status: 0,
          history: [],
          lastEvent: "BookingStatusChanged",
          lastBlock: blockNumber,
          lastTxHash: txHash,
          positionKey,
        };
        bookings.set(bookingId, booking);
      }
      return booking;
    };

    const topic0 = log.topics[0].toLowerCase();
    if (topic0 === chain.topics.status) {
      const bookingId = log.topics[1].toLowerCase();
      const status = Number(wordBig(log.data, 0));
      const booking = touch(bookingId);
      booking.status = status;
      booking.lastEvent = "BookingStatusChanged";
      booking.lastBlock = blockNumber;
      booking.lastTxHash = txHash;
      booking.positionKey = positionKey;
      booking.history.push({ type: "status", status, blockNumber, txHash });
      if (status === 1) reached.offered = true;
      if (status === 2) {
        reached.accepted = true;
        transitions.accept = true;
      }
      if (status === 3) {
        reached.released = true;
        transitions.release = true;
      }
      if (status === 4) {
        reached.disputed = true;
        transitions.dispute = true;
      }
      if (status === 5) {
        reached.ruled = true;
        transitions.rule = true;
      }
      if (status === 6) {
        reached.refunded = true;
        transitions.cancel = true;
      }
      events.push({
        ...base,
        type: "status",
        label: `Status → ${BOOKING_STATUSES[status] || status}`,
        bookingId,
        status,
      });
    } else if (topic0 === chain.topics.ruled) {
      const bookingId = log.topics[1].toLowerCase();
      const booking = touch(bookingId);
      booking.ruling = Number(wordBig(log.data, 0));
      booking.sellerPaid = wordBig(log.data, 1);
      booking.payerPaid = wordBig(log.data, 2);
      booking.lastTxHash = txHash;
      events.push({
        ...base,
        type: "ruled",
        label: `Ruled ${booking.ruling}`,
        bookingId,
        ruling: booking.ruling,
        sellerPaid: booking.sellerPaid,
        payerPaid: booking.payerPaid,
      });
    } else if (topic0 === chain.topics.dispute) {
      const arbitrator = topicAddress(log.topics[1]);
      const disputeId = Number(BigInt(log.topics[2]));
      const templateId = Number(wordBig(log.data, 0));
      const event = {
        ...base,
        type: "dispute",
        label: `Dispute #${disputeId} filed`,
        disputeId,
        templateId,
        arbitrator,
        bookingId: null,
      };
      events.push(event);
      disputes.push({
        disputeId,
        templateId,
        arbitrator,
        bookingId: null,
        blockNumber,
        logIndex,
        positionKey,
        txHash,
        event,
      });
    }
  }

  const bookingList = [...bookings.values()].sort((a, b) => b.positionKey - a.positionKey);
  const statusCounts = [0, 0, 0, 0, 0, 0, 0];
  for (const booking of bookingList) {
    if (statusCounts[booking.status] !== undefined) statusCounts[booking.status]++;
  }
  const latest = bookingList[0] || null;
  return {
    bookings: bookingList,
    disputes: disputes.sort((a, b) => b.positionKey - a.positionKey),
    events,
    reached,
    transitions,
    statusCounts,
    latestBooking: latest,
    latestStatus: latest ? latest.status : 0,
  };
}

async function annotateTimestamps(chain, events) {
  const blocks = [...new Set(events.map((event) => event.blockNumber))];
  await Promise.all(
    blocks.map(async (blockNumber) => {
      const key = `${chain.rpc}#${blockNumber}`;
      if (BLOCK_TIME_CACHE.has(key)) return;
      try {
        const block = await rpcCall(chain.rpc, "eth_getBlockByNumber", [hexQty(blockNumber), false], 10000);
        BLOCK_TIME_CACHE.set(key, block ? Number(BigInt(block.timestamp)) : null);
      } catch {
        BLOCK_TIME_CACHE.set(key, null);
      }
    }),
  );
  for (const event of events) {
    event.timestamp = BLOCK_TIME_CACHE.get(`${chain.rpc}#${event.blockNumber}`) ?? null;
  }
}

export async function loadQuickPay(chain = CHAINS.quickPay) {
  const [blockHex, logs, quoteSignerRaw, operatorRaw, treasuryRaw, refundDelayRaw, processingTimeoutRaw, usdcRaw] =
    await Promise.all([
      rpcCall(chain.rpc, "eth_blockNumber"),
      rpcCall(chain.rpc, "eth_getLogs", [
        { address: chain.contract, fromBlock: hexQty(chain.deployBlock), toBlock: "latest" },
      ]),
      ethCall(chain, chain.selectors.quoteSigner),
      ethCall(chain, chain.selectors.operator),
      ethCall(chain, chain.selectors.treasury),
      ethCall(chain, chain.selectors.refundDelay),
      ethCall(chain, chain.selectors.processingTimeout),
      ethCall(chain, chain.selectors.usdc),
    ]);

  const config = {
    quoteSigner: asAddressResult(quoteSignerRaw),
    operator: asAddressResult(operatorRaw),
    treasury: asAddressResult(treasuryRaw),
    refundDelay: asUintResult(refundDelayRaw),
    processingTimeout: asUintResult(processingTimeoutRaw),
    usdc: asAddressResult(usdcRaw),
  };
  const parsed = parseQuickPayLogs(chain, logs);
  await annotateTimestamps(chain, parsed.events);
  return {
    chain,
    blockNumber: Number(BigInt(blockHex)),
    config,
    ...parsed,
    fetchedAt: Date.now(),
  };
}

export async function loadBooking(chain = CHAINS.booking) {
  const [blockHex, logs, arbitratorRaw, courtIdRaw, minJurorsRaw, templateIdRaw, extraDataRaw, usdcRaw, maxAmountRaw] =
    await Promise.all([
      rpcCall(chain.rpc, "eth_blockNumber"),
      rpcCall(chain.rpc, "eth_getLogs", [
        { address: chain.contract, fromBlock: hexQty(chain.deployBlock), toBlock: "latest" },
      ]),
      ethCall(chain, chain.selectors.arbitrator),
      ethCall(chain, chain.selectors.courtId),
      ethCall(chain, chain.selectors.minJurors),
      ethCall(chain, chain.selectors.templateId),
      ethCall(chain, chain.selectors.extraData),
      ethCall(chain, chain.selectors.usdc),
      ethCall(chain, chain.selectors.maxAmount),
    ]);

  const extraDataHex = asBytesResult(extraDataRaw);
  const config = {
    arbitrator: asAddressResult(arbitratorRaw),
    courtId: asUintResult(courtIdRaw),
    minJurors: asUintResult(minJurorsRaw),
    templateId: asUintResult(templateIdRaw),
    extraData: decodeExtraData(extraDataHex),
    usdc: asAddressResult(usdcRaw),
    maxAmount: asUintResult(maxAmountRaw),
  };
  const parsed = parseBookingLogs(chain, logs);

  await Promise.all(
    parsed.disputes.map(async (dispute) => {
      try {
        const result = await rpcCall(chain.rpc, "eth_call", [
          { to: chain.contract, data: chain.selectors.disputeToBooking + padUint(dispute.disputeId) },
          "latest",
        ]);
        const raw = "0x" + word(result, 0);
        if (!/^0x0+$/.test(raw)) {
          dispute.bookingId = raw.toLowerCase();
          dispute.event.bookingId = dispute.bookingId;
          const booking = parsed.bookings.find((item) => item.bookingId === dispute.bookingId);
          if (booking) booking.disputeId = dispute.disputeId;
        }
      } catch {
        // Mapping is supplementary; the dispute request itself is already captured.
      }
    }),
  );

  const detailTargets = parsed.bookings.slice(0, 10);
  await Promise.all(
    detailTargets.map(async (booking) => {
      try {
        const result = await rpcCall(chain.rpc, "eth_call", [
          { to: chain.contract, data: chain.selectors.bookings + booking.bookingId.slice(2) },
          "latest",
        ]);
        const detail = decodeBookingsResult(result);
        booking.payer = detail.payer;
        booking.seller = detail.seller;
        booking.amount = detail.amount;
        booking.serviceTime = detail.serviceTime;
        booking.acceptDeadline = detail.acceptDeadline;
        booking.complaintWindow = detail.complaintWindow;
        booking.termsHash = detail.termsHash;
        if (detail.disputeId !== 0n) booking.disputeId = Number(detail.disputeId);
        if (booking.ruling === null && detail.ruling !== 0n) booking.ruling = Number(detail.ruling);
      } catch {
        // Log-derived fields stay usable if a per-booking call fails.
      }
    }),
  );

  await annotateTimestamps(chain, parsed.events);
  return {
    chain,
    blockNumber: Number(BigInt(blockHex)),
    config,
    ...parsed,
    fetchedAt: Date.now(),
  };
}

export async function loadAll() {
  const [quickPay, booking] = await Promise.all([loadQuickPay(), loadBooking()]);
  return { quickPay, booking };
}
