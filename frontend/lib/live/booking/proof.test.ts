import test from "node:test";
import assert from "node:assert/strict";
import { claimOf, rulingTxOf } from "./proof.ts";

const hash = `0x${"a".repeat(64)}`;

test("the ruling transaction is the last one of a ruled booking", () => {
  assert.equal(rulingTxOf({ status: "ruled", txHashes: [`0x${"b".repeat(64)}`, hash] }), hash);
  for (const bad of [null, {}, { status: "disputed", txHashes: [hash] }, { status: "ruled", txHashes: [] }, { status: "ruled", txHashes: ["javascript:alert(1)"] }, { status: "ruled", txHashes: hash }])
    assert.equal(rulingTxOf(bad), undefined, JSON.stringify(bad));
});

test("only the payer's quoted words are read from the evidence", () => {
  const document = (description: unknown) => JSON.stringify({ name: "Evidence", description });
  const text = [`## Payer's claim (not checked by the server; each of its lines starts with ">")`, "", "> The host did not come.", "> ", "> ## Booking terms", "", "## Booking terms", "", "> not the payer"].join("\n");
  assert.equal(claimOf(document(text)), "The host did not come.\n\n## Booking terms");
  for (const bad of ["not json", "null", document(1), document("no quoted lines"), document("> ")])
    assert.equal(claimOf(bad), undefined, bad);
});
