import crypto from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { POST as createOrderPOST } from "../../src/app/api/razorpay/create-order/route.js";
import { GET as orderStatusGET } from "../../src/app/api/razorpay/order-status/route.js";
import { POST as verifyPaymentPOST } from "../../src/app/api/razorpay/verify-payment/route.js";
import { POST as webhookPOST } from "../../src/app/api/razorpay/webhook/route.js";
import { RECEIPT_COOKIE_NAME } from "../../src/lib/razorpay.js";

const VALID_CUSTOMER = {
  fullName: "Aarav Sharma",
  email: "aarav@example.com",
  phone: "9876543210",
  addressLine1: "42 Indiranagar 100 Feet Road",
  addressLine2: "Floor 3",
  city: "Bengaluru",
  state: "Karnataka",
  postalCode: "560038",
  notes: "Call on arrival",
};

const VALID_ITEMS = [{ variantId: "var_deskmat_medium", quantity: 2 }]; // 2 * 2199 = 4398 INR = 439800 paise

function jsonRequest(body) {
  return new Request("http://localhost:3000/api/razorpay/test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function signRazorpay(orderId, paymentId, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

function withTestEnv(fn) {
  const prevId = process.env.RAZORPAY_KEY_ID;
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const prevFactory = globalThis.__mockRazorpayFactory;
  const prevConsoleError = console.error;

  process.env.RAZORPAY_KEY_ID = "rzp_test_route_key";
  process.env.RAZORPAY_KEY_SECRET = "route_test_secret_123";
  process.env.RAZORPAY_WEBHOOK_SECRET = "webhook_test_secret_123";
  console.error = () => {};
  delete globalThis.__shopVerifiedRazorpayStore;

  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (prevId === undefined) delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID = prevId;
      if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = prevSecret;
      if (prevWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;
      globalThis.__mockRazorpayFactory = prevFactory;
      console.error = prevConsoleError;
      delete globalThis.__shopVerifiedRazorpayStore;
    });
}

test("POST /api/razorpay/create-order rejects malformed JSON, non-object bodies, invalid customer, invalid cart, and missing credentials", async () => {
  await withTestEnv(async () => {
    const badJson = await createOrderPOST(jsonRequest("{bad-json"));
    assert.equal(badJson.status, 400);

    for (const nonObject of [null, [], "str", 123]) {
      const res = await createOrderPOST(jsonRequest(nonObject));
      assert.equal(res.status, 400);
      assert.equal((await res.json()).ok, false);
    }

    const badCustomer = await createOrderPOST(
      jsonRequest({
        customer: { ...VALID_CUSTOMER, phone: "abc9876543210" },
        items: VALID_ITEMS,
      })
    );
    assert.equal(badCustomer.status, 400);

    const emptyCart = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: [] })
    );
    assert.equal(emptyCart.status, 400);

    const soldOutCart = await createOrderPOST(
      jsonRequest({
        customer: VALID_CUSTOMER,
        items: [{ variantId: "var_hoodie_xl", quantity: 1 }],
      })
    );
    assert.equal(soldOutCart.status, 400);

    delete process.env.RAZORPAY_KEY_SECRET;
    const unconfigured = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    assert.equal(unconfigured.status, 503);
  });
});

test("POST /api/razorpay/create-order creates authoritative order without legacy payment_capture and sanitizes upstream errors", async () => {
  await withTestEnv(async () => {
    let capturedCreatePayload = null;
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          capturedCreatePayload = payload;
          return {
            id: "order_test_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
    });

    const res = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.keyId, "rzp_test_route_key");
    assert.equal(data.razorpayOrderId, "order_test_001");
    assert.equal(data.amount, 439800);
    assert.equal(data.currency, "INR");
    assert.match(data.orderToken, /^v1\.\d+\.[0-9a-f]{64}$/);
    assert.deepEqual(data.summary, {
      totalQuantity: 2,
      subtotalAmount: 4398,
      shippingAmount: 0,
      totalAmount: 4398,
      currencyCode: "INR",
    });

    // Legacy payment_capture must NOT be sent
    assert.equal("payment_capture" in capturedCreatePayload, false);
    assert.equal(capturedCreatePayload.amount, 439800);

    // Upstream 401 should be sanitized
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create() {
          const err = new Error("Auth failed");
          err.statusCode = 401;
          err.error = { code: "BAD_REQUEST_ERROR", description: "Secret leaked" };
          throw err;
        },
      },
    });

    const authErrRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    assert.equal(authErrRes.status, 401);
    const authErrData = await authErrRes.json();
    assert.equal(authErrData.ok, false);
    assert.ok(!authErrData.error.includes("Secret leaked"));
  });
});

test("POST /api/razorpay/verify-payment enforces input guards, HMAC signature, orderToken integrity, and payment capture verification", async () => {
  await withTestEnv(async () => {
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_verify_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: "order_verify_001",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "upi",
          };
        },
      },
    });

    const orderRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const { razorpayOrderId, orderToken } = await orderRes.json();
    const paymentId = "pay_verify_001";
    const signature = signRazorpay(
      razorpayOrderId,
      paymentId,
      process.env.RAZORPAY_KEY_SECRET
    );

    // Malformed JSON / non-object
    assert.equal((await verifyPaymentPOST(jsonRequest("{bad"))).status, 400);
    assert.equal((await verifyPaymentPOST(jsonRequest([]))).status, 400);

    // Missing orderToken must fail upfront with 400
    const missingTokenRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(missingTokenRes.status, 400);

    // Invalid Razorpay signature
    const badSigRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: "0".repeat(64),
        orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(badSigRes.status, 400);

    // Tampered items (orderToken mismatch)
    const tamperedItemsRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        orderToken,
        items: [{ variantId: "var_deskmat_medium", quantity: 1 }],
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(tamperedItemsRes.status, 400);

    // Tampered customer (orderToken mismatch)
    const tamperedCustomerRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        orderToken,
        items: VALID_ITEMS,
        customer: { ...VALID_CUSTOMER, city: "Mumbai" },
      })
    );
    assert.equal(tamperedCustomerRes.status, 400);

    // Happy path
    const okRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.ok, true);
    assert.equal(okData.order.status, "paid");
    assert.equal(okData.order.totalAmount, 4398);
    assert.equal(okData.order.paymentMethod, "upi");

    // Duplicate replay returns 409 duplicate: true with recovered order
    const dupRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
        orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(dupRes.status, 409);
    const dupData = await dupRes.json();
    assert.equal(dupData.duplicate, true);
    assert.equal(dupData.order.id, okData.order.id);

    // Signed HttpOnly receipt cookie enables authorized order-status lookup
    const receiptCookie = okRes.cookies.get(RECEIPT_COOKIE_NAME)?.value;
    assert.ok(receiptCookie);

    const unauthStatus = await orderStatusGET({
      url: `http://localhost:3000/api/razorpay/order-status?orderId=${okData.order.id}`,
    });
    assert.equal(unauthStatus.status, 401);

    const missingOrderId = await orderStatusGET({
      url: "http://localhost:3000/api/razorpay/order-status",
    });
    assert.equal(missingOrderId.status, 400);

    const authStatus = await orderStatusGET({
      url: `http://localhost:3000/api/razorpay/order-status?orderId=${okData.order.id}`,
      cookies: {
        get(name) {
          return name === RECEIPT_COOKIE_NAME ? { value: receiptCookie } : undefined;
        },
      },
    });
    assert.equal(authStatus.status, 200);
    const statusData = await authStatus.json();
    assert.equal(statusData.ok, true);
    assert.equal(statusData.order.id, okData.order.id);

    // Valid cookie for an order not present in store returns 404
    delete globalThis.__shopVerifiedRazorpayStore;
    const missingFromStore = await orderStatusGET({
      url: `http://localhost:3000/api/razorpay/order-status?orderId=${okData.order.id}`,
      cookies: {
        get(name) {
          return name === RECEIPT_COOKIE_NAME ? { value: receiptCookie } : undefined;
        },
      },
    });
    assert.equal(missingFromStore.status, 404);
  });
});

test("POST /api/razorpay/verify-payment prevents concurrent TOCTOU race and releases lock on failures", async () => {
  await withTestEnv(async () => {
    let fetchCount = 0;
    let releaseFetchGate;
    const fetchGate = new Promise((resolve) => {
      releaseFetchGate = resolve;
    });

    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_race_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          fetchCount += 1;
          await fetchGate;
          return {
            id: paymentId,
            order_id: "order_race_001",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "card",
          };
        },
      },
    });

    const orderRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const { razorpayOrderId, orderToken } = await orderRes.json();
    const paymentId = "pay_race_001";
    const signature = signRazorpay(
      razorpayOrderId,
      paymentId,
      process.env.RAZORPAY_KEY_SECRET
    );
    const payload = {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
      orderToken,
      items: VALID_ITEMS,
      customer: VALID_CUSTOMER,
    };

    const req1 = verifyPaymentPOST(jsonRequest(payload));
    const req2 = verifyPaymentPOST(jsonRequest(payload));
    await Promise.resolve();
    releaseFetchGate();

    const [res1, res2] = await Promise.all([req1, req2]);
    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(fetchCount, 1);

    // Now test lock release when Razorpay fetch rejects, allowing clean retry
    let shouldFail = true;
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(p) {
          return {
            id: "order_retry_002",
            amount: p.amount,
            currency: p.currency,
            receipt: p.receipt,
          };
        },
      },
      payments: {
        async fetch(pid) {
          if (shouldFail) {
            throw new Error("Transient timeout");
          }
          return {
            id: pid,
            order_id: "order_retry_002",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "netbanking",
          };
        },
      },
    });

    const order2Res = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const order2Data = await order2Res.json();
    const sig2 = signRazorpay(
      order2Data.razorpayOrderId,
      "pay_retry_002",
      process.env.RAZORPAY_KEY_SECRET
    );
    const retryPayload = {
      razorpay_order_id: order2Data.razorpayOrderId,
      razorpay_payment_id: "pay_retry_002",
      razorpay_signature: sig2,
      orderToken: order2Data.orderToken,
      items: VALID_ITEMS,
      customer: VALID_CUSTOMER,
    };

    const failedAttempt = await verifyPaymentPOST(jsonRequest(retryPayload));
    assert.equal(failedAttempt.status, 500);

    shouldFail = false;
    const retrySuccess = await verifyPaymentPOST(jsonRequest(retryPayload));
    assert.equal(retrySuccess.status, 200);
  });
});

test("POST /api/razorpay/verify-payment captures authorized payments and rejects mismatched/failed payments", async () => {
  await withTestEnv(async () => {
    const captureCalls = [];
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_auth_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: "order_auth_001",
            amount: 439800,
            currency: "INR",
            status: "authorized",
            method: "card",
          };
        },
        async capture(paymentId, amount, currency) {
          captureCalls.push({ paymentId, amount, currency });
          return {
            id: paymentId,
            order_id: "order_auth_001",
            amount,
            currency,
            status: "captured",
            method: "card",
          };
        },
      },
    });

    const orderRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const { razorpayOrderId, orderToken } = await orderRes.json();
    const sig = signRazorpay(
      razorpayOrderId,
      "pay_auth_001",
      process.env.RAZORPAY_KEY_SECRET
    );

    const authCaptureRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: "pay_auth_001",
        razorpay_signature: sig,
        orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(authCaptureRes.status, 200);
    assert.deepEqual(captureCalls, [
      { paymentId: "pay_auth_001", amount: 439800, currency: "INR" },
    ]);

    // Mismatched payment amount or failed status must fail with 400 and release lock
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_mismatch_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: "order_mismatch_001",
            amount: 100, // mismatched!
            currency: "INR",
            status: "captured",
          };
        },
      },
    });

    const orderMisRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const misData = await orderMisRes.json();
    const misSig = signRazorpay(
      misData.razorpayOrderId,
      "pay_mismatch_001",
      process.env.RAZORPAY_KEY_SECRET
    );
    const misVerifyRes = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: misData.razorpayOrderId,
        razorpay_payment_id: "pay_mismatch_001",
        razorpay_signature: misSig,
        orderToken: misData.orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(misVerifyRes.status, 400);

    // Individual missing fields on verify-payment must fail with 400
    for (const field of ["razorpay_order_id", "razorpay_payment_id", "razorpay_signature", "orderToken"]) {
      const partial = {
        razorpay_order_id: misData.razorpayOrderId,
        razorpay_payment_id: "pay_missing_field",
        razorpay_signature: misSig,
        orderToken: misData.orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      };
      delete partial[field];
      assert.equal((await verifyPaymentPOST(jsonRequest(partial))).status, 400);
    }

    // Wrong order_id, wrong currency, failed status, and failed capture must all return 400 and release lock
    for (const badPayment of [
      null,
      { id: "pay_edge", order_id: "order_wrong", amount: 439800, currency: "INR", status: "captured" },
      { id: "pay_edge", order_id: "order_mismatch_001", amount: 439800, currency: "USD", status: "captured" },
      { id: "pay_edge", order_id: "order_mismatch_001", amount: 439800, currency: "INR", status: "failed" },
    ]) {
      globalThis.__mockRazorpayFactory = () => ({
        payments: {
          async fetch() {
            return badPayment;
          },
        },
      });
      const edgeSig = signRazorpay(
        misData.razorpayOrderId,
        "pay_edge",
        process.env.RAZORPAY_KEY_SECRET
      );
      const edgeRes = await verifyPaymentPOST(
        jsonRequest({
          razorpay_order_id: misData.razorpayOrderId,
          razorpay_payment_id: "pay_edge",
          razorpay_signature: edgeSig,
          orderToken: misData.orderToken,
          items: VALID_ITEMS,
          customer: VALID_CUSTOMER,
        })
      );
      assert.equal(edgeRes.status, 400);
    }
  });
});

test("POST /api/razorpay/webhook verifies webhook signature, reconciles pending orders, handles payment.failed, and deduplicates", async () => {
  await withTestEnv(async () => {
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_wh_001",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: "order_wh_001",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "upi",
          };
        },
      },
    });

    const createRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const { razorpayOrderId, orderToken } = await createRes.json();

    const makeWebhookRequest = (payload, sigOverride) => {
      const raw = JSON.stringify(payload);
      const sig =
        sigOverride !== undefined
          ? sigOverride
          : crypto
              .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
              .update(raw)
              .digest("hex");
      return new Request("http://localhost:3000/api/razorpay/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(sig ? { "x-razorpay-signature": sig } : {}),
        },
        body: raw,
      });
    };

    // Missing or invalid signature fails with 400
    assert.equal((await webhookPOST(makeWebhookRequest({ event: "payment.captured" }, ""))).status, 400);
    assert.equal((await webhookPOST(makeWebhookRequest({ event: "payment.captured" }, "bad_sig"))).status, 400);

    // payment.failed must not lock out future payments on the same order
    const failedEvent = await webhookPOST(
      makeWebhookRequest({
        event: "payment.failed",
        payload: {
          payment: {
            entity: {
              id: "pay_wh_failed",
              order_id: razorpayOrderId,
              error_description: "Insufficient funds",
            },
          },
        },
      })
    );
    assert.equal(failedEvent.status, 200);

    // Amount mismatch on payment.captured fails with 400 and releases lock
    globalThis.__mockRazorpayFactory = () => ({
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: razorpayOrderId,
            amount: 100,
            currency: "INR",
            status: "captured",
          };
        },
      },
    });
    const mismatchWh = await webhookPOST(
      makeWebhookRequest({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: "pay_wh_001",
              order_id: razorpayOrderId,
              amount: 100,
              currency: "INR",
              status: "captured",
            },
          },
        },
      })
    );
    assert.equal(mismatchWh.status, 400);

    // Valid payment.captured reconciles order
    globalThis.__mockRazorpayFactory = () => ({
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: razorpayOrderId,
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "upi",
          };
        },
      },
    });
    const capturedPayload = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_001",
            order_id: razorpayOrderId,
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "upi",
          },
        },
      },
    };
    const okWh = await webhookPOST(makeWebhookRequest(capturedPayload));
    assert.equal(okWh.status, 200);
    const okWhData = await okWh.json();
    assert.equal(okWhData.ok, true);
    assert.equal(okWhData.reconciled, true);

    // Duplicate webhook returns 200 idempotently
    const dupWh = await webhookPOST(makeWebhookRequest(capturedPayload));
    assert.equal(dupWh.status, 200);
    assert.equal((await dupWh.json()).duplicate, true);

    // Subsequent client verify-payment recovers the reconciled order via 409 duplicate + order
    const sig = signRazorpay(
      razorpayOrderId,
      "pay_wh_001",
      process.env.RAZORPAY_KEY_SECRET
    );
    const clientVerifyAfterWh = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: "pay_wh_001",
        razorpay_signature: sig,
        orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(clientVerifyAfterWh.status, 409);
    const recoverData = await clientVerifyAfterWh.json();
    assert.equal(recoverData.duplicate, true);
    assert.equal(recoverData.order.verifiedVia, "webhook");
    assert.equal(recoverData.order.totalAmount, 4398);

    // Ignored webhook events return 200 without locking
    const ignoredWh = await webhookPOST(
      makeWebhookRequest({ event: "refund.processed", payload: {} })
    );
    assert.equal(ignoredWh.status, 200);
    assert.equal((await ignoredWh.json()).ignored, true);

    // Webhook payment without pendingOrder still marks processed and allows client verify-payment to backfill order
    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_wh_no_pending",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          return {
            id: paymentId,
            order_id: "order_wh_no_pending",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "card",
          };
        },
      },
    });
    const noPendingOrderRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const noPendingData = await noPendingOrderRes.json();
    // Simulate pending order evicted/expired on server before webhook fires
    globalThis.__shopVerifiedRazorpayStore.pendingOrders.delete(noPendingData.razorpayOrderId);

    const orderPaidWh = await webhookPOST(
      makeWebhookRequest({
        event: "order.paid",
        payload: {
          order: { entity: { id: noPendingData.razorpayOrderId } },
          payment: {
            entity: {
              id: "pay_wh_nopending",
              order_id: noPendingData.razorpayOrderId,
              amount: 439800,
              currency: "INR",
              status: "captured",
              method: "card",
            },
          },
        },
      })
    );
    assert.equal(orderPaidWh.status, 200);
    assert.equal((await orderPaidWh.json()).reconciled, false);

    const backfillVerify = await verifyPaymentPOST(
      jsonRequest({
        razorpay_order_id: noPendingData.razorpayOrderId,
        razorpay_payment_id: "pay_wh_nopending",
        razorpay_signature: signRazorpay(
          noPendingData.razorpayOrderId,
          "pay_wh_nopending",
          process.env.RAZORPAY_KEY_SECRET
        ),
        orderToken: noPendingData.orderToken,
        items: VALID_ITEMS,
        customer: VALID_CUSTOMER,
      })
    );
    assert.equal(backfillVerify.status, 409);
    const backfillData = await backfillVerify.json();
    assert.equal(backfillData.duplicate, true);
    assert.equal(backfillData.order.id, `ord_${noPendingData.razorpayOrderId}`);

    // Missing webhook secret returns 503
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const unconfiguredWh = await webhookPOST(makeWebhookRequest(capturedPayload, "dummy_sig"));
    assert.equal(unconfiguredWh.status, 503);

    // Oversized webhook payload returns 413
    const hugeWebhookReq = new Request("http://localhost:3000/api/razorpay/webhook", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": "dummy_sig",
      },
      body: "x".repeat(260 * 1024),
    });
    assert.equal((await webhookPOST(hugeWebhookReq)).status, 413);
  });
});

test("POST /api/razorpay/verify-payment deduplicates concurrent duplicate backfill requests", async () => {
  await withTestEnv(async () => {
    let backfillFetchCount = 0;
    let releaseBackfillGate;
    const backfillGate = new Promise((resolve) => {
      releaseBackfillGate = resolve;
    });

    globalThis.__mockRazorpayFactory = () => ({
      orders: {
        async create(payload) {
          return {
            id: "order_backfill_race",
            amount: payload.amount,
            currency: payload.currency,
            receipt: payload.receipt,
          };
        },
      },
      payments: {
        async fetch(paymentId) {
          backfillFetchCount += 1;
          await backfillGate;
          return {
            id: paymentId,
            order_id: "order_backfill_race",
            amount: 439800,
            currency: "INR",
            status: "captured",
            method: "upi",
          };
        },
      },
    });

    const createRes = await createOrderPOST(
      jsonRequest({ customer: VALID_CUSTOMER, items: VALID_ITEMS })
    );
    const { razorpayOrderId, orderToken } = await createRes.json();
    // Simulate webhook having marked order processed without saving a verifiedOrder record
    globalThis.__shopVerifiedRazorpayStore.orderIds.set(razorpayOrderId, Date.now());
    globalThis.__shopVerifiedRazorpayStore.paymentIds.set("pay_backfill_race", Date.now());

    const payload = {
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: "pay_backfill_race",
      razorpay_signature: signRazorpay(
        razorpayOrderId,
        "pay_backfill_race",
        process.env.RAZORPAY_KEY_SECRET
      ),
      orderToken,
      items: VALID_ITEMS,
      customer: VALID_CUSTOMER,
    };

    const req1 = verifyPaymentPOST(jsonRequest(payload));
    const req2 = verifyPaymentPOST(jsonRequest(payload));
    await Promise.resolve();
    releaseBackfillGate();

    const [res1, res2] = await Promise.all([req1, req2]);
    assert.equal(res1.status, 409);
    assert.equal(res2.status, 409);
    assert.equal(backfillFetchCount, 1);
    const data1 = await res1.json();
    const data2 = await res2.json();
    assert.equal(data1.order.id, `ord_${razorpayOrderId}`);
    assert.equal(data2.order.id, `ord_${razorpayOrderId}`);
  });
});
