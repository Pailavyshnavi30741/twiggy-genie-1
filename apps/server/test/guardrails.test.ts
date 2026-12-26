import { test } from "node:test";
import assert from "node:assert/strict";
import { unsafeReason, isOpen, needsHighValueApproval, cartHash } from "../src/guardrails.ts";

const d = { isVeg: true, isJain: null, isEgg: false, allergens: ["Peanuts"] };
test("allergen rejected", () => assert.match(unsafeReason(d, "veg", ["peanut"])!, /contains/));
test("missing allergen data rejected", () => assert.ok(unsafeReason({ ...d, allergens: null }, "veg", ["milk"])));
test("unknown Jain rejected", () => assert.ok(unsafeReason(d, "jain", [])));
test("non-veg rejected for veg", () => assert.ok(unsafeReason({ ...d, isVeg: false }, "veg", [])));
test("overnight hours", () => {
  assert.equal(isOpen("18:00", "02:00", new Date("2026-01-01T19:30:00Z")), true); // 01:00 IST
  assert.equal(isOpen("18:00", "02:00", new Date("2026-01-01T06:30:00Z")), false); // 12:00 IST
});
test("approval only above 2000 rupees", () => {
  assert.equal(needsHighValueApproval(200_000), false);
  assert.equal(needsHighValueApproval(200_001), true);
});
test("cart change alters hash", () => {
  const a = { dishId: "a", quantity: 1, price: 100 };
  assert.notEqual(cartHash([a]), cartHash([{ ...a, quantity: 2 }]));
});
