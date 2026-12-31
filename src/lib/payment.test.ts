import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PAYMENT_METHOD,
  formatPaymentMethod,
  getEftBankDetails,
  normalizePaymentMethod,
} from "./payment";

test("normalizePaymentMethod defaults to eft and recognizes cash variants", () => {
  assert.equal(normalizePaymentMethod(undefined), DEFAULT_PAYMENT_METHOD);
  assert.equal(normalizePaymentMethod(""), "eft");
  assert.equal(normalizePaymentMethod("EFT"), "eft");
  assert.equal(normalizePaymentMethod("Bank Transfer"), "eft");
  assert.equal(normalizePaymentMethod("cash"), "cash");
  assert.equal(normalizePaymentMethod("Cash on pickup"), "cash");
  assert.equal(normalizePaymentMethod("corporate"), "corporate");
  assert.equal(normalizePaymentMethod("Corporate Account (Monthly Invoice)"), "corporate");
  assert.equal(normalizePaymentMethod("Account invoice"), "corporate");
});

test("formatPaymentMethod returns human-readable labels", () => {
  assert.equal(formatPaymentMethod("eft"), "Bank EFT");
  assert.equal(formatPaymentMethod("cash"), "Cash on Pickup");
  assert.equal(formatPaymentMethod("corporate"), "Corporate Account (Monthly Invoice)");
});

test("getEftBankDetails returns null when required fields are missing", () => {
  assert.equal(getEftBankDetails({}), null);
  assert.equal(getEftBankDetails({ EFT_BANK_NAME: "FNB" }), null);
  assert.equal(getEftBankDetails({ EFT_ACCOUNT_NUMBER: "62000000000" }), null);
});

test("getEftBankDetails returns normalized details when configured", () => {
  const details = getEftBankDetails({
    EFT_BANK_NAME: " FNB ",
    EFT_ACCOUNT_NAME: " Nyokolodi Transit (Pty) Ltd ",
    EFT_ACCOUNT_NUMBER: " 62000000000 ",
    EFT_BRANCH_CODE: " 250655 ",
    EFT_ACCOUNT_TYPE: " Business Cheque ",
  });

  assert.deepEqual(details, {
    bankName: "FNB",
    accountName: "Nyokolodi Transit (Pty) Ltd",
    accountNumber: "62000000000",
    branchCode: "250655",
    accountType: "Business Cheque",
  });
});
