import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import {
  acquireDurablePaymentLock,
  getPendingOrder,
  getStoreBackendName,
  getVerifiedOrder,
  markDurablePaymentProcessed,
  recordPaymentFailure,
  releaseDurablePaymentLock,
  savePendingOrder,
} from "../../src/lib/order-store.js";

test("file-backed order store persists pending orders, verified orders, and replay locks across restarts", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shop-store-test-"));
  const storePath = path.join(tmpDir, "store.json");
  const prevPath = process.env.RAZORPAY_STORE_PATH;
  const prevBackend = process.env.RAZORPAY_STORE_BACKEND;

  try {
    delete process.env.RAZORPAY_STORE_BACKEND;
    process.env.RAZORPAY_STORE_PATH = storePath;
    delete globalThis.__shopVerifiedRazorpayStore;

    assert.equal(getStoreBackendName(), "file");

    await savePendingOrder({
      razorpayOrderId: "order_file_001",
      amountInPaise: 219900,
      currencyCode: "INR",
      totalQuantity: 1,
      subtotalAmount: 2199,
      shippingAmount: 0,
      totalAmount: 2199,
      items: [{ variantId: "var_deskmat_medium", quantity: 1 }],
      customer: { fullName: "Aarav Sharma" },
    });

    const lock = await acquireDurablePaymentLock({
      orderId: "order_file_001",
      paymentId: "pay_file_001",
    });
    assert.deepEqual(lock, { ok: true });

    const orderRecord = {
      id: "ord_order_file_001",
      orderNumber: "ORD-FILE01",
      razorpayOrderId: "order_file_001",
      razorpayPaymentId: "pay_file_001",
      status: "paid",
      totalAmount: 2199,
    };

    await markDurablePaymentProcessed({
      orderId: "order_file_001",
      paymentId: "pay_file_001",
      order: orderRecord,
    });

    // Simulate full process restart by clearing globalThis in-memory state
    delete globalThis.__shopVerifiedRazorpayStore;

    assert.equal(await getPendingOrder("order_file_001"), null);
    assert.deepEqual(await getVerifiedOrder("ord_order_file_001"), orderRecord);
    assert.deepEqual(await getVerifiedOrder("order_file_001"), orderRecord);

    const replayLock = await acquireDurablePaymentLock({
      orderId: "order_file_001",
      paymentId: "pay_file_001",
    });
    assert.deepEqual(replayLock, { ok: false, reason: "duplicate" });
  } finally {
    if (prevPath === undefined) delete process.env.RAZORPAY_STORE_PATH;
    else process.env.RAZORPAY_STORE_PATH = prevPath;
    if (prevBackend === undefined) delete process.env.RAZORPAY_STORE_BACKEND;
    else process.env.RAZORPAY_STORE_BACKEND = prevBackend;
    delete globalThis.__shopVerifiedRazorpayStore;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("Redis REST order store handles distributed locks, duplicates, and order persistence", async () => {
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevBackend = process.env.RAZORPAY_STORE_BACKEND;
  const prevFetch = globalThis.fetch;

  const kv = new Map();

  try {
    delete process.env.RAZORPAY_STORE_BACKEND;
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-redis.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_token_123";
    delete globalThis.__shopVerifiedRazorpayStore;

    assert.equal(getStoreBackendName(), "redis");

    globalThis.fetch = async (url, init) => {
      assert.equal(url, "https://mock-redis.upstash.io/pipeline");
      const cmds = JSON.parse(init.body);
      const results = cmds.map((cmd) => {
        const [op, ...args] = cmd;
        if (op === "GET") {
          return { result: kv.has(args[0]) ? kv.get(args[0]) : null };
        }
        if (op === "SET") {
          const [key, val, ...flags] = args;
          if (flags.includes("NX") && kv.has(key)) {
            return { result: null };
          }
          kv.set(key, val);
          return { result: "OK" };
        }
        if (op === "DEL") {
          let count = 0;
          for (const k of args) {
            if (kv.delete(k)) count += 1;
          }
          return { result: count };
        }
        throw new Error(`Unsupported mock Redis op: ${op}`);
      });

      return new Response(JSON.stringify(results), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const lock1 = await acquireDurablePaymentLock({
      orderId: "order_redis_1",
      paymentId: "pay_redis_1",
    });
    assert.deepEqual(lock1, { ok: true });

    // Simulate a second worker instance (no local memory lock, but Redis has lock)
    delete globalThis.__shopVerifiedRazorpayStore;
    const worker2Lock = await acquireDurablePaymentLock({
      orderId: "order_redis_1",
      paymentId: "pay_redis_1",
    });
    assert.deepEqual(worker2Lock, { ok: false, reason: "in_flight" });

    await releaseDurablePaymentLock({
      orderId: "order_redis_1",
      paymentId: "pay_redis_1",
    });

    const lockAfterRelease = await acquireDurablePaymentLock({
      orderId: "order_redis_1",
      paymentId: "pay_redis_1",
    });
    assert.deepEqual(lockAfterRelease, { ok: true });

    const order = {
      id: "ord_order_redis_1",
      orderNumber: "ORD-REDIS1",
      razorpayOrderId: "order_redis_1",
      razorpayPaymentId: "pay_redis_1",
      status: "paid",
    };

    await savePendingOrder({
      razorpayOrderId: "order_redis_fail",
      amountInPaise: 100000,
      currencyCode: "INR",
    });
    await recordPaymentFailure({
      razorpayOrderId: "order_redis_fail",
      razorpayPaymentId: "pay_redis_fail_1",
      reason: "Bank declined",
    });
    const failedPending = await getPendingOrder("order_redis_fail");
    assert.equal(failedPending?.lastFailedPaymentId, "pay_redis_fail_1");
    assert.equal(failedPending?.lastFailureReason, "Bank declined");

    await markDurablePaymentProcessed({
      orderId: "order_redis_1",
      paymentId: "pay_redis_1",
      order,
    });

    // Simulate fresh worker checking processed state & recovering verified order
    delete globalThis.__shopVerifiedRazorpayStore;
    assert.deepEqual(
      await acquireDurablePaymentLock({
        orderId: "order_redis_1",
        paymentId: "pay_redis_1",
      }),
      { ok: false, reason: "duplicate" }
    );
    assert.deepEqual(await getVerifiedOrder("ord_order_redis_1"), order);
    assert.deepEqual(await getVerifiedOrder("ORD-REDIS1"), order);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    if (prevBackend === undefined) delete process.env.RAZORPAY_STORE_BACKEND;
    else process.env.RAZORPAY_STORE_BACKEND = prevBackend;
    delete globalThis.__shopVerifiedRazorpayStore;
  }
});

test("file-backed store recovers cleanly from corrupt JSON and Redis store fails closed on upstream error", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shop-corrupt-test-"));
  const storePath = path.join(tmpDir, "corrupt.json");
  const prevPath = process.env.RAZORPAY_STORE_PATH;
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const prevFetch = globalThis.fetch;

  try {
    fs.writeFileSync(storePath, "{not valid json", "utf8");
    process.env.RAZORPAY_STORE_PATH = storePath;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete globalThis.__shopVerifiedRazorpayStore;

    assert.equal(await getVerifiedOrder("ord_missing"), null);
    assert.deepEqual(
      await acquireDurablePaymentLock({ orderId: "ord_ok", paymentId: "pay_ok" }),
      { ok: true }
    );
    await releaseDurablePaymentLock({ orderId: "ord_ok", paymentId: "pay_ok" });

    // Redis outage should fail closed with 503 and release local in-flight lock
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-redis.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock_token_123";
    delete globalThis.__shopVerifiedRazorpayStore;
    globalThis.fetch = async () => new Response("Internal error", { status: 500 });

    await assert.rejects(
      () => acquireDurablePaymentLock({ orderId: "ord_err", paymentId: "pay_err" }),
      (err) => err.statusCode === 503
    );

    // Local lock must have been released on Redis failure
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    assert.deepEqual(
      await acquireDurablePaymentLock({ orderId: "ord_err", paymentId: "pay_err" }),
      { ok: true }
    );
  } finally {
    globalThis.fetch = prevFetch;
    if (prevPath === undefined) delete process.env.RAZORPAY_STORE_PATH;
    else process.env.RAZORPAY_STORE_PATH = prevPath;
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
    delete globalThis.__shopVerifiedRazorpayStore;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("file-backed store does not commit in-memory state when atomic disk write fails", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "shop-rollback-test-"));
  const prevPath = process.env.RAZORPAY_STORE_PATH;

  try {
    // Point RAZORPAY_STORE_PATH to an existing directory so rename() fails with EISDIR/ENOTEMPTY
    process.env.RAZORPAY_STORE_PATH = tmpDir;
    delete globalThis.__shopVerifiedRazorpayStore;

    await assert.rejects(() =>
      savePendingOrder({
        razorpayOrderId: "order_disk_fail",
        amountInPaise: 1000,
      })
    );

    assert.equal(await getPendingOrder("order_disk_fail"), null);
  } finally {
    if (prevPath === undefined) delete process.env.RAZORPAY_STORE_PATH;
    else process.env.RAZORPAY_STORE_PATH = prevPath;
    delete globalThis.__shopVerifiedRazorpayStore;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
