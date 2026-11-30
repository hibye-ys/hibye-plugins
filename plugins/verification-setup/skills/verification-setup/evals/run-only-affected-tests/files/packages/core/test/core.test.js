import test from "node:test";
import assert from "node:assert/strict";
import { slugify, formatPrice } from "../src/index.js";

test("core: slugify lowercases and hyphenates", () => {
  assert.equal(slugify("Hello World!"), "hello-world");
});

test("core: formatPrice renders dollars", () => {
  assert.equal(formatPrice(1234), "$12.34");
});
