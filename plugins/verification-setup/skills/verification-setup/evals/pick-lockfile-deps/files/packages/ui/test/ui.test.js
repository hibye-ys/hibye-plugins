import test from "node:test";
import assert from "node:assert/strict";
import { badge } from "../src/view.js";

test("ui: badge caps at 9+", () => {
  assert.equal(badge(12), "9+");
});
