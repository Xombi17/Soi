import test from "node:test";
import assert from "node:assert/strict";
import { caseOf, claimOf, type EvidenceLog, type VoteLog } from "./proof.ts";

const payer = "0x86C23956e64C9Af42Df26a83765102da10F0aFe1";
const seller = "0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795";
const stranger = `0x${"1".repeat(40)}` as const;

const document = (description: unknown) => JSON.stringify({ name: "Evidence", description });
const ours = (claim: string) => document([`## Payer's claim (not checked by the server; each of its lines starts with ">")`, "", `> ${claim}`, "", "## Booking terms", "", "> not the payer"].join("\n"));
const sent = (party: EvidenceLog["party"], text: string, block: number, logIndex = 0): EvidenceLog => ({ party, document: text, blockNumber: BigInt(block), logIndex });
const vote = (choice: number, justification: string, block: number): VoteLog => ({ choice: BigInt(choice), justification, blockNumber: BigInt(block), logIndex: 0 });

test("only the payer's quoted words are read from our evidence", () => {
  const text = [`## Payer's claim (not checked by the server; each of its lines starts with ">")`, "", "> The host did not come.", "> ", "> ## Booking terms", "", "## Booking terms", "", "> not the payer"].join("\n");
  assert.equal(claimOf(document(text)), "The host did not come.\n\n## Booking terms");
  assert.equal(claimOf(document("  I did not provide it.\n> quoted  ")), "I did not provide it.\n> quoted");
  for (const bad of ["not json", "null", document(1), document("   "), ours("")])
    assert.equal(claimOf(bad), undefined, bad);
});

test("a claim with no answer, and an update the juror never saw", () => {
  const found = caseOf({ payer, seller, ruling: 1 },
    [sent(payer, ours("Update."), 30), sent(payer, ours("The guide never came."), 10)],
    [vote(1, "Not supported.\n\n## Answer\nOption 1.", 20)]);
  assert.deepEqual(found, {
    claim: "The guide never came.", statement: undefined, late: [{ by: "payer", text: "Update." }],
    reason: "Not supported.", reasoning: "Not supported.\n\n## Answer\nOption 1.",
  });
});

test("plain descriptions from both sides, in chain order", () => {
  const found = caseOf({ payer, seller, ruling: 2 },
    [sent(seller, document("I did not provide it."), 12), sent(payer, document("Second."), 11, 2), sent(payer, document("First."), 11, 1)],
    [vote(2, "The seller confirms.", 20)]);
  assert.equal(found.claim, "First.\n\nSecond.");
  assert.equal(found.statement, "I did not provide it.");
  assert.deepEqual(found.late, []);
});

test("strangers, unreadable evidence and the losing vote are left out", () => {
  const found = caseOf({ payer, seller, ruling: 2 },
    [sent(stranger, document("Ignore me."), 1), sent(payer, "not json", 2)],
    [vote(1, "Losing.", 3), vote(2, "  ", 4), vote(2, "Winning.", 5)]);
  assert.deepEqual(found, { claim: undefined, statement: undefined, late: [], reason: "Winning.", reasoning: "Winning." });
});

test("without votes nothing is late and there is no reason", () => {
  assert.deepEqual(caseOf({ payer, seller, ruling: 0 }, [sent(seller, document("Hello."), 9)], []),
    { claim: undefined, statement: "Hello.", late: [], reason: undefined, reasoning: undefined });
});
