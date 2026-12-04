import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import {
  acquirePaymentProcessingLock,
  buildUpdatedReceiptCookieValue,
  createOrderIntegrityToken,
  createRazorpayClient,
  getRazorpayCredentials,
  getRazorpayWebhookSecret,
  handleRazorpayRouteError,
  hasValidReceiptCookieAccess,
  isDuplicatePaymentOrOrder,
  markPaymentAndOrderProcessed,
  releasePaymentProcessingLock,
  verifyOrderIntegrityToken,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "../../src/lib/razorpay.js";

function withEnv(vars, fn) {
  const previous = {};
  for (const key of Object.keys(vars)) {
    previous[key] = process.env[key];
    if (vars[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = vars[key];
    }
  }
  try {
    return fn();
  } finally {
    for (const key of Object.keys(vars)) {
      if (previous[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[key];
      }
    }
  }
}

const SAMPLE_CUSTOMER = {
  fullName: "Aarav Sharma",
  email: "aarav@example.com",
  phone: "9876543210",
  addressLine1: "42 Indiranagar 100 Feet Road",
  addressLine2: "",
  city: "Bengaluru",
  state: "Karnataka",
  postalCode: "560038",
  notes: "",
};

test("getRazorpayCredentials rejects missing and placeholder credentials with 503", () => {
  withEnv({ RAZORPAY_KEY_ID: undefined, RAZORPAY_KEY_SECRET: undefined }, () => {
    assert.throws(() => getRazorpayCredentials(), (err) => err.statusCode === 503);
  });

  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_your_key_id_here",
      RAZORPAY_KEY_SECRET: "real_secret_value",
    },
    () => {
      assert.throws(() => getRazorpayCredentials(), (err) => err.statusCode === 503);
    }
  );

  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_1234567890",
      RAZORPAY_KEY_SECRET: "your_razorpay_key_secret_here",
    },
    () => {
      assert.throws(() => getRazorpayCredentials(), (err) => err.statusCode === 503);
    }
  );

  withEnv(
    {
      RAZORPAY_KEY_ID: "  rzp_test_valid_id  ",
      RAZORPAY_KEY_SECRET: "  valid_secret_123  ",
    },
    () => {
      assert.deepEqual(getRazorpayCredentials(), {
        keyId: "rzp_test_valid_id",
        keySecret: "valid_secret_123",
      });
      const { client, keyId, keySecret } = createRazorpayClient();
      assert.equal(keyId, "rzp_test_valid_id");
      assert.equal(keySecret, "valid_secret_123");
      assert.ok(client);
    }
  );
});

test("order integrity token verifies canonical payload, rejects tampering, expiry, malformed tokens, and secret changes", () => {
  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_key",
      RAZORPAY_KEY_SECRET: "super_secret_1",
    },
    () => {
      const token = createOrderIntegrityToken({
        razorpayOrderId: "order_123",
        amountInPaise: 219900,
        items: [
          { variantId: "var_b", quantity: 1 },
          { variantId: "var_a", quantity: 2 },
        ],
        customer: SAMPLE_CUSTOMER,
      });

      assert.match(token, /^v1\.\d+\.[0-9a-f]{64}$/);

      // Canonicalization: item order & whitespace trimming should still verify
      assert.equal(
        verifyOrderIntegrityToken(token, {
          razorpayOrderId: "order_123",
          amountInPaise: 219900,
          items: [
            { variantId: " var_a ", quantity: "2" },
            { variantId: "var_b", quantity: 1 },
          ],
          customer: { ...SAMPLE_CUSTOMER, fullName: "  Aarav Sharma  " },
        }),
        true
      );

      // Tampering checks
      assert.equal(
        verifyOrderIntegrityToken(token, {
          razorpayOrderId: "order_other",
          amountInPaise: 219900,
          items: [
            { variantId: "var_a", quantity: 2 },
            { variantId: "var_b", quantity: 1 },
          ],
          customer: SAMPLE_CUSTOMER,
        }),
        false
      );
      assert.equal(
        verifyOrderIntegrityToken(token, {
          razorpayOrderId: "order_123",
          amountInPaise: 100,
          items: [
            { variantId: "var_a", quantity: 2 },
            { variantId: "var_b", quantity: 1 },
          ],
          customer: SAMPLE_CUSTOMER,
        }),
        false
      );
      assert.equal(
        verifyOrderIntegrityToken(token, {
          razorpayOrderId: "order_123",
          amountInPaise: 219900,
          items: [
            { variantId: "var_a", quantity: 3 },
            { variantId: "var_b", quantity: 1 },
          ],
          customer: SAMPLE_CUSTOMER,
        }),
        false
      );
      assert.equal(
        verifyOrderIntegrityToken(token, {
          razorpayOrderId: "order_123",
          amountInPaise: 219900,
          items: [
            { variantId: "var_a", quantity: 2 },
            { variantId: "var_b", quantity: 1 },
          ],
          customer: { ...SAMPLE_CUSTOMER, postalCode: "110001" },
        }),
        false
      );

      // Malformed tokens (including non-decimal expiry exponents/hex)
      for (const badToken of [
        "",
        null,
        undefined,
        "v2.9999999999999.abc",
        "v1.notanumber.abc",
        "v1.1e15.abc",
        "v1.0xff.abc",
        "v1.9999999999999",
        "v1.1.",
      ]) {
        assert.equal(
          verifyOrderIntegrityToken(badToken, {
            razorpayOrderId: "order_123",
            amountInPaise: 219900,
            items: [
              { variantId: "var_a", quantity: 2 },
              { variantId: "var_b", quantity: 1 },
            ],
            customer: SAMPLE_CUSTOMER,
          }),
          false
        );
      }

      // Expiry check via Date.now mock
      const realDateNow = Date.now;
      try {
        Date.now = () => realDateNow() + 25 * 60 * 60 * 1000;
        assert.equal(
          verifyOrderIntegrityToken(token, {
            razorpayOrderId: "order_123",
            amountInPaise: 219900,
            items: [
              { variantId: "var_a", quantity: 2 },
              { variantId: "var_b", quantity: 1 },
            ],
            customer: SAMPLE_CUSTOMER,
          }),
          false
        );
      } finally {
        Date.now = realDateNow;
      }

      // Secret rotation invalidates token
      withEnv({ RAZORPAY_KEY_SECRET: "different_secret" }, () => {
        assert.equal(
          verifyOrderIntegrityToken(token, {
            razorpayOrderId: "order_123",
            amountInPaise: 219900,
            items: [
              { variantId: "var_a", quantity: 2 },
              { variantId: "var_b", quantity: 1 },
            ],
            customer: SAMPLE_CUSTOMER,
          }),
          false
        );
      });
    }
  );
});

test("verifyRazorpaySignature validates HMAC-SHA256 signatures in constant time", () => {
  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_key",
      RAZORPAY_KEY_SECRET: "sig_secret_abc",
    },
    () => {
      const sig = crypto
        .createHmac("sha256", "sig_secret_abc")
        .update("order_abc|pay_xyz")
        .digest("hex");

      assert.equal(
        verifyRazorpaySignature({ orderId: "order_abc", paymentId: "pay_xyz", signature: sig }),
        true
      );
      assert.equal(
        verifyRazorpaySignature({ orderId: "order_abc", paymentId: "pay_other", signature: sig }),
        false
      );
      assert.equal(
        verifyRazorpaySignature({ orderId: "order_abc", paymentId: "pay_xyz", signature: "deadbeef" }),
        false
      );
      assert.equal(
        verifyRazorpaySignature({ orderId: "", paymentId: "pay_xyz", signature: sig }),
        false
      );
      assert.equal(
        verifyRazorpaySignature({ orderId: "order_abc", paymentId: null, signature: sig }),
        false
      );
    }
  );
});

test("in-flight payment locks, duplicate detection, and bounded LRU store work properly", () => {
  delete globalThis.__shopVerifiedRazorpayStore;

  const orderId = "order_lock_1";
  const paymentId = "pay_lock_1";

  assert.deepEqual(acquirePaymentProcessingLock({ orderId, paymentId }), { ok: true });
  assert.deepEqual(acquirePaymentProcessingLock({ orderId, paymentId }), {
    ok: false,
    reason: "in_flight",
  });
  assert.deepEqual(acquirePaymentProcessingLock({ orderId, paymentId: "pay_other" }), {
    ok: false,
    reason: "in_flight",
  });

  releasePaymentProcessingLock({ orderId, paymentId });
  assert.deepEqual(acquirePaymentProcessingLock({ orderId, paymentId }), { ok: true });

  markPaymentAndOrderProcessed({ orderId, paymentId });
  assert.equal(isDuplicatePaymentOrOrder({ orderId, paymentId: "unseen" }), true);
  assert.equal(isDuplicatePaymentOrOrder({ orderId: "unseen", paymentId }), true);
  assert.equal(isDuplicatePaymentOrOrder({ orderId: "unseen", paymentId: "unseen" }), false);
  assert.deepEqual(acquirePaymentProcessingLock({ orderId, paymentId }), {
    ok: false,
    reason: "duplicate",
  });

  // Bounded eviction above 10000 entries
  for (let i = 0; i < 10005; i++) {
    markPaymentAndOrderProcessed({ orderId: `ord_bound_${i}`, paymentId: `pay_bound_${i}` });
  }
  assert.equal(isDuplicatePaymentOrOrder({ orderId: "ord_bound_0", paymentId: "pay_bound_0" }), false);
  assert.equal(
    isDuplicatePaymentOrOrder({ orderId: "ord_bound_10004", paymentId: "pay_bound_10004" }),
    true
  );
});

test("handleRazorpayRouteError sanitizes upstream messages and maps HTTP status codes", async () => {
  const originalConsoleError = console.error;
  console.error = () => {};
  try {
    const r503 = handleRazorpayRouteError(
      "create-order",
      { statusCode: 503, error: { description: "internal key dump" } },
      "Fallback"
    );
    assert.equal(r503.status, 503);
    assert.deepEqual(await r503.json(), {
      ok: false,
      error: "Payment gateway is not configured on the server.",
    });

    const r401 = handleRazorpayRouteError(
      "create-order",
      { statusCode: 401, error: { description: "bad secret" } },
      "Fallback"
    );
    assert.equal(r401.status, 401);
    assert.deepEqual(await r401.json(), {
      ok: false,
      error: "Payment gateway authentication failed. Please verify server configuration.",
    });

    const r400 = handleRazorpayRouteError(
      "verify-payment",
      { statusCode: 400, error: { description: "sensitive upstream detail" } },
      "Safe fallback error"
    );
    assert.equal(r400.status, 400);
    assert.deepEqual(await r400.json(), {
      ok: false,
      error: "Safe fallback error",
    });

    const rInvalid = handleRazorpayRouteError(
      "verify-payment",
      { statusCode: 999, message: "boom" },
      "Safe fallback error"
    );
    assert.equal(rInvalid.status, 500);
  } finally {
    console.error = originalConsoleError;
  }
});

test("webhook signature verification and receipt access cookies validate inputs, tampering, and bounds", () => {
  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_key",
      RAZORPAY_KEY_SECRET: "receipt_secret_123",
      RAZORPAY_WEBHOOK_SECRET: undefined,
    },
    () => {
      assert.throws(() => getRazorpayWebhookSecret(), (err) => err.statusCode === 503);
    }
  );

  withEnv(
    {
      RAZORPAY_KEY_ID: "rzp_test_key",
      RAZORPAY_KEY_SECRET: "receipt_secret_123",
      RAZORPAY_WEBHOOK_SECRET: "whsec_real_123",
    },
    () => {
      const rawBody = JSON.stringify({ event: "payment.captured" });
      const validWhSig = crypto
        .createHmac("sha256", "whsec_real_123")
        .update(rawBody)
        .digest("hex");

      assert.equal(verifyRazorpayWebhookSignature({ rawBody, signature: validWhSig }), true);
      assert.equal(verifyRazorpayWebhookSignature({ rawBody, signature: ` ${validWhSig} ` }), true);
      assert.equal(verifyRazorpayWebhookSignature({ rawBody, signature: "0".repeat(64) }), false);
      assert.equal(verifyRazorpayWebhookSignature({ rawBody: "", signature: validWhSig }), false);

      let cookieVal = "";
      for (let i = 1; i <= 12; i++) {
        cookieVal = buildUpdatedReceiptCookieValue(cookieVal, {
          orderId: `ord_order_${i}`,
          razorpayOrderId: `order_${i}`,
        });
      }
      // Bounded to last 10 entries: oldest (1, 2) evicted, newest (12) valid
      assert.equal(hasValidReceiptCookieAccess(cookieVal, "ord_order_1"), false);
      assert.equal(hasValidReceiptCookieAccess(cookieVal, "ord_order_2"), false);
      assert.equal(hasValidReceiptCookieAccess(cookieVal, "ord_order_12"), true);
      assert.equal(hasValidReceiptCookieAccess(cookieVal, "order_12"), true);

      // Tampering cookie payload invalidates access
      const tampered = cookieVal.replace("ord_order_12", "ord_order_99");
      assert.equal(hasValidReceiptCookieAccess(tampered, "ord_order_99"), false);
      assert.equal(hasValidReceiptCookieAccess("not-json", "ord_order_12"), false);
    }
  );
});
