import test from "node:test";
import assert from "node:assert/strict";
import { productPath, priceLabel } from "../src/routes.js";

test("api: productPath builds slug path", () => {
  assert.equal(productPath("Red Chair"), "/products/red-chair");
});

test("api: priceLabel renders dollars", () => {
  assert.equal(priceLabel(2500), "$25.00");
});
