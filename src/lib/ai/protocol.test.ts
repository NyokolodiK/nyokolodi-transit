import test from "node:test";
import assert from "node:assert/strict";
import { extractDirective } from "./protocol";

test("extractDirective parses paymentMethod on booking directives", () => {
  const reply = [
    "Please review your summary and tap Confirm.",
    'APPLY:{"kind":"booking","service":"Airport Transfer","pickup":"Centurion","dropoff":"OR Tambo","date":"2026-12-20","time":"06:30","passengers":2,"luggage":2,"vehicle":"sedan","paymentMethod":"cash","name":"Sipho","phone":"0820000000"}',
  ].join("\n");

  const result = extractDirective(reply);
  assert.equal(result.text, "Please review your summary and tap Confirm.");
  assert.equal(result.directive?.kind, "booking");
  if (result.directive?.kind === "booking") {
    assert.equal(result.directive.paymentMethod, "cash");
  }
});
