import test from "node:test";
import assert from "node:assert/strict";
import { receiptLine } from "../src/jobs.js";

test("worker: receiptLine combines name and price", () => {
  assert.equal(receiptLine({ name: "Lamp", cents: 990 }), "Lamp: $9.90");
});

test("worker: receiptLine renders zero cents", () => {
  assert.equal(receiptLine({ name: "Gift", cents: 0 }), "Gift: $0.00");
});
