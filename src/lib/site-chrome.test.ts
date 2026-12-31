import test from "node:test";
import assert from "node:assert/strict";
import { shouldShowChatWidget } from "./site-chrome";

test("hides the floating chat widget on dispatch and corporate portals", () => {
  assert.equal(shouldShowChatWidget("/dispatch"), false);
  assert.equal(shouldShowChatWidget("/dispatch/login"), false);
  assert.equal(shouldShowChatWidget("/corporate"), false);
  assert.equal(shouldShowChatWidget("/corporate/login"), false);
});

test("keeps the chat widget on customer-facing pages", () => {
  assert.equal(shouldShowChatWidget("/"), true);
  assert.equal(shouldShowChatWidget("/shuttle"), true);
  assert.equal(shouldShowChatWidget("/bookings/manage"), true);
  assert.equal(shouldShowChatWidget("/bookings/reply"), true);
  assert.equal(shouldShowChatWidget(null), true);
});

test("does not match unrelated paths that only share a prefix", () => {
  assert.equal(shouldShowChatWidget("/dispatch-guide"), true);
  assert.equal(shouldShowChatWidget("/corporate-travel"), true);
});
