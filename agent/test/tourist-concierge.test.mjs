import { describe, expect, it } from "vitest";

import { bookingReply, evaluate, parse, stubWorkflow } from "./tourist-concierge.fixture.mjs";

function routeDispute(nodes, parsed) {
  const route = nodes.get("Route Command");
  const index = route.config.parameters.rules.values.findIndex((rule) =>
    rule.conditions.conditions.some(({ leftValue, rightValue }) =>
      evaluate(leftValue, parsed) === rightValue,
    ),
  );
  const branch = route.cases.get(index);
  const [{ leftValue }] = branch.config.parameters.conditions.conditions;
  return evaluate(leftValue, parsed) ? branch.yes : branch.no;
}

const bookingId = "0x" + "AB".repeat(32);

describe("Telegram booking lookup", () => {
  const reply = (response) => bookingReply(response, bookingId);
  const txHash = "0x" + "a1".repeat(32);

  it("displays the confirmed odd-unit USDC split and ruling transaction", () => {
    const message = reply({
      status: "ruled",
      ruling: 3,
      rulingPayout: { payerPaidUsdc: "0.500001", sellerPaidUsdc: "0.500000", txHash },
    });
    expect(message).toContain("Ruling: 3\nBuyer payout: 0.500001 USDC\nSeller payout: 0.500000 USDC");
    expect(message).toContain(`Ruling transaction: ${txHash}`);
    expect(message).not.toContain("Money stays in the contract");
  });

  it("keeps ruling zero and zero USDC while avoiding a duplicate hash", () => {
    const offerTx = "0x" + "b2".repeat(32);
    const message = reply({
      status: "ruled",
      ruling: 0,
      txHashes: [offerTx, `0x${txHash.slice(2).toUpperCase()}`],
      rulingPayout: { payerPaidUsdc: "0.000000", sellerPaidUsdc: "1.000000", txHash },
    });
    expect(message).toContain("Ruling: 0\nBuyer payout: 0.000000 USDC\nSeller payout: 1.000000 USDC");
    expect(message).toContain(`Ruling transaction: ${txHash}\ntx: ${offerTx}`);
    expect(message.toLowerCase().split(txHash)).toHaveLength(2);
  });

  it("reports a ruling without guessing its payout", () => {
    const message = reply({ status: "ruled", ruling: 2 });
    expect(message).toContain("Ruling: 2\nRuling payout amounts are unavailable.");
    expect(message).not.toContain("Buyer payout");
    expect(message).not.toContain("Money stays in the contract");
  });

  it("continues reporting a pending dispute", () => {
    const message = reply({ status: "disputed", disputeId: "0" });
    expect(message).toContain("Status: disputed\nDispute ID: 0");
    expect(message).toContain("Money stays in the contract");
    expect(message).not.toMatch(/Ruling:|payout/i);
  });
});

describe("Telegram dispute handoff", () => {
  it("opens the exact in-app form for a bytes32 ID with repeated whitespace", () => {
    const { nodes } = stubWorkflow();
    const parsed = parse(nodes, `  /DISPUTE \t\n ${bookingId}  `);
    const reply = routeDispute(nodes, { ...parsed, appUrl: "https://soi.example/" });
    expect(reply.type).toBe("n8n-nodes-base.telegram");
    const parameters = reply.config.parameters;
    const url = parameters.inlineKeyboard.rows[0].row.buttons[0].additionalFields.url;
    expect(evaluate(url, { ...parsed, appUrl: "https://soi.example/" })).toBe(
      `https://soi.example/bookings/${bookingId.toLowerCase()}/dispute`,
    );
    expect(parameters.text).toMatch(/wallet that paid.*sign your evidence.*review the arbitration fee/);
  });

  it.each([
    "/dispute",
    "/dispute 0x123",
    `/dispute ${bookingId.slice(0, -1)}z`,
    `/dispute ${bookingId}/../anything`,
    `/dispute ${bookingId} private complaint`,
  ])("replies with usage for %s", (message) => {
    const { nodes } = stubWorkflow();
    const parsed = parse(nodes, message);
    const reply = routeDispute(nodes, parsed);
    expect(reply.config.name).toBe("Send Dispute Usage");
    expect(reply.config.parameters.text).toContain("Enter your evidence in the app.");
    expect(reply.config.parameters).not.toHaveProperty("inlineKeyboard");
    expect(JSON.stringify(parsed)).not.toContain("private complaint");
  });

  it("only reads the API and preserves the receipt webhook", () => {
    const { nodes, workflow } = stubWorkflow();
    const httpNodes = [...nodes.values()].filter(({ type }) => type === "n8n-nodes-base.httpRequest");
    expect(httpNodes.map(({ config }) => [config.name, config.parameters.method])).toEqual([
      ["Fetch Order", "GET"],
      ["Fetch Booking", "GET"],
      ["Fetch Terms", "GET"],
    ]);
    expect(workflow.starts.map(({ config }) => config.name)).toEqual([
      "Telegram Updates",
      "Settlement Receipt Webhook",
    ]);
  });
});
