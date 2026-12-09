import "server-only";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const PROCESSED_STORE_KEY = "__shopVerifiedRazorpayStore";
const MAX_PROCESSED_ENTRIES = 10000;
const MAX_STORED_ORDERS = 2000;
const IN_FLIGHT_LOCK_TTL_MS = 120 * 1000; // 2 minutes
const PENDING_ORDER_TTL_SEC = 24 * 60 * 60; // 24 hours
const PROCESSED_RECORD_TTL_SEC = 90 * 24 * 60 * 60; // 90 days
const REDIS_TIMEOUT_MS = 8000;

function getProcessedStore() {
  const existing = globalThis[PROCESSED_STORE_KEY];
  if (
    !existing ||
    !(existing.paymentIds instanceof Map) ||
    !(existing.orderIds instanceof Map) ||
    !(existing.inFlightOrders instanceof Set) ||
    !(existing.inFlightPayments instanceof Set) ||
    !(existing.pendingOrders instanceof Map) ||
    !(existing.verifiedOrders instanceof Map) ||
    !(existing.orderByRazorpayId instanceof Map) ||
    !(existing.orderByNumber instanceof Map)
  ) {
    globalThis[PROCESSED_STORE_KEY] = {
      paymentIds: new Map(),
      orderIds: new Map(),
      inFlightOrders: new Set(),
      inFlightPayments: new Set(),
      pendingOrders: new Map(),
      verifiedOrders: new Map(),
      orderByRazorpayId: new Map(),
      orderByNumber: new Map(),
      hydratedFromDisk: false,
      diskMtimeMs: 0,
      fileQueue: Promise.resolve(),
      resolvedFilePath: null,
    };
  }
  return globalThis[PROCESSED_STORE_KEY];
}

function setBoundedEntry(
  map,
  key,
  value,
  maxEntries = MAX_PROCESSED_ENTRIES
) {
  if (!key) return;
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function getRedisConfig() {
  const url = (
    process.env.UPSTASH_REDIS_REST_URL ||
    process.env.KV_REST_API_URL ||
    ""
  ).trim();
  const token = (
    process.env.UPSTASH_REDIS_REST_TOKEN ||
    process.env.KV_REST_API_TOKEN ||
    ""
  ).trim();

  if (
    !url ||
    !token ||
    url.includes("your-redis-instance") ||
    token.includes("your_upstash_redis_rest_token")
  ) {
    return null;
  }

  return {
    url: url.replace(/\/+$/, ""),
    token,
  };
}

function isRunningUnderNodeTest() {
  return (
    process.execArgv.includes("--test") ||
    process.argv.includes("--test") ||
    Boolean(process.env.NODE_TEST_CONTEXT)
  );
}

export function getStoreBackendName() {
  if (process.env.RAZORPAY_STORE_BACKEND === "memory") {
    return "memory";
  }
  if (getRedisConfig()) {
    return "redis";
  }
  if (!process.env.RAZORPAY_STORE_PATH && isRunningUnderNodeTest()) {
    return "memory";
  }
  return "file";
}

async function runRedisPipeline(commands) {
  const config = getRedisConfig();
  if (!config) {
    throw new Error("Redis REST configuration is missing.");
  }

  let response;
  try {
    response = await fetch(`${config.url}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(commands),
      cache: "no-store",
      signal:
        typeof AbortSignal !== "undefined" &&
        typeof AbortSignal.timeout === "function"
          ? AbortSignal.timeout(REDIS_TIMEOUT_MS)
          : undefined,
    });
  } catch (error) {
    const err = new Error(
      error?.name === "TimeoutError"
        ? "Distributed store request timed out."
        : "Distributed store request failed."
    );
    err.statusCode = 503;
    throw err;
  }

  if (!response.ok) {
    const err = new Error(
      `Distributed store request failed with HTTP ${response.status}.`
    );
    err.statusCode = 503;
    throw err;
  }

  const results = await response.json();
  if (!Array.isArray(results)) {
    const err = new Error("Unexpected response from distributed store.");
    err.statusCode = 503;
    throw err;
  }

  for (const entry of results) {
    if (entry?.error) {
      const err = new Error(`Distributed store error: ${entry.error}`);
      err.statusCode = 503;
      throw err;
    }
  }

  return results.map((entry) => entry?.result ?? null);
}

function getDefaultStoreFilePath() {
  const store = getProcessedStore();
  if (process.env.RAZORPAY_STORE_PATH) {
    return path.resolve(process.env.RAZORPAY_STORE_PATH);
  }
  if (store.resolvedFilePath) {
    return store.resolvedFilePath;
  }
  return path.join(process.cwd(), ".data", "razorpay-store.json");
}

function serializeStoreSnapshot(store) {
  return JSON.stringify({
    version: 1,
    paymentIds: Array.from(store.paymentIds.entries()),
    orderIds: Array.from(store.orderIds.entries()),
    pendingOrders: Array.from(store.pendingOrders.entries()),
    verifiedOrders: Array.from(store.verifiedOrders.entries()),
  });
}

function applyDiskSnapshot(store, parsed) {
  if (!parsed || typeof parsed !== "object") return;

  store.paymentIds.clear();
  store.orderIds.clear();
  store.pendingOrders.clear();
  store.verifiedOrders.clear();
  store.orderByRazorpayId.clear();
  store.orderByNumber.clear();

  if (Array.isArray(parsed.paymentIds)) {
    for (const [key, val] of parsed.paymentIds) {
      if (typeof key === "string" && key) {
        setBoundedEntry(store.paymentIds, key, val, MAX_PROCESSED_ENTRIES);
      }
    }
  }
  if (Array.isArray(parsed.orderIds)) {
    for (const [key, val] of parsed.orderIds) {
      if (typeof key === "string" && key) {
        setBoundedEntry(store.orderIds, key, val, MAX_PROCESSED_ENTRIES);
      }
    }
  }
  if (Array.isArray(parsed.pendingOrders)) {
    for (const [key, val] of parsed.pendingOrders) {
      if (typeof key === "string" && key && val && typeof val === "object") {
        setBoundedEntry(store.pendingOrders, key, val, MAX_STORED_ORDERS);
      }
    }
  }
  if (Array.isArray(parsed.verifiedOrders)) {
    for (const [key, val] of parsed.verifiedOrders) {
      if (typeof key === "string" && key && val && typeof val === "object") {
        setBoundedEntry(store.verifiedOrders, key, val, MAX_STORED_ORDERS);
        if (val.razorpayOrderId) {
          setBoundedEntry(
            store.orderByRazorpayId,
            val.razorpayOrderId,
            val.id,
            MAX_STORED_ORDERS
          );
        }
        if (val.orderNumber) {
          setBoundedEntry(
            store.orderByNumber,
            val.orderNumber,
            val.id,
            MAX_STORED_ORDERS
          );
        }
      }
    }
  }
}

function hydrateFileStoreSync(store) {
  const filePath = getDefaultStoreFilePath();
  try {
    const stat = fs.statSync(filePath);
    if (store.hydratedFromDisk && stat.mtimeMs === store.diskMtimeMs) {
      return;
    }
    const raw = fs.readFileSync(filePath, "utf8");
    if (raw.trim()) {
      applyDiskSnapshot(store, JSON.parse(raw));
    }
    store.diskMtimeMs = stat.mtimeMs;
    store.hydratedFromDisk = true;
  } catch {
    store.hydratedFromDisk = true;
  }
}

async function writeFileStoreAtomically(store) {
  let targetPath = getDefaultStoreFilePath();
  const payload = serializeStoreSnapshot(store);

  const tryWrite = async (filePath) => {
    await fsp.mkdir(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fsp.writeFile(tmpPath, payload, "utf8");
    await fsp.rename(tmpPath, filePath);
    const stat = await fsp.stat(filePath);
    store.diskMtimeMs = stat.mtimeMs;
    store.resolvedFilePath = filePath;
  };

  try {
    await tryWrite(targetPath);
  } catch (error) {
    if (
      !process.env.RAZORPAY_STORE_PATH &&
      (error?.code === "EROFS" ||
        error?.code === "EACCES" ||
        error?.code === "EPERM")
    ) {
      targetPath = path.join(os.tmpdir(), "shop-razorpay-store.json");
      await tryWrite(targetPath);
      return;
    }
    throw error;
  }
}

function createStagedStore(store) {
  return {
    paymentIds: new Map(store.paymentIds),
    orderIds: new Map(store.orderIds),
    inFlightOrders: store.inFlightOrders,
    inFlightPayments: store.inFlightPayments,
    pendingOrders: new Map(store.pendingOrders),
    verifiedOrders: new Map(store.verifiedOrders),
    orderByRazorpayId: new Map(store.orderByRazorpayId),
    orderByNumber: new Map(store.orderByNumber),
    hydratedFromDisk: store.hydratedFromDisk,
    diskMtimeMs: store.diskMtimeMs,
    resolvedFilePath: store.resolvedFilePath,
  };
}

function commitStagedStore(target, staged) {
  target.paymentIds = staged.paymentIds;
  target.orderIds = staged.orderIds;
  target.pendingOrders = staged.pendingOrders;
  target.verifiedOrders = staged.verifiedOrders;
  target.orderByRazorpayId = staged.orderByRazorpayId;
  target.orderByNumber = staged.orderByNumber;
  target.hydratedFromDisk = staged.hydratedFromDisk;
  target.diskMtimeMs = staged.diskMtimeMs;
  target.resolvedFilePath = staged.resolvedFilePath;
}

function enqueueFileMutation(fn) {
  const store = getProcessedStore();
  const run = store.fileQueue.then(async () => {
    hydrateFileStoreSync(store);
    const staged = createStagedStore(store);
    const result = await fn(staged);
    await writeFileStoreAtomically(staged);
    commitStagedStore(store, staged);
    return result;
  });
  store.fileQueue = run.catch(() => {});
  return run;
}

function reserveInMemoryLock(store, { orderId, paymentId }) {
  if (store.orderIds.has(orderId) || store.paymentIds.has(paymentId)) {
    return { ok: false, reason: "duplicate" };
  }
  if (
    store.inFlightOrders.has(orderId) ||
    store.inFlightPayments.has(paymentId)
  ) {
    return { ok: false, reason: "in_flight" };
  }
  if (orderId) store.inFlightOrders.add(orderId);
  if (paymentId) store.inFlightPayments.add(paymentId);
  return { ok: true };
}

function releaseInMemoryLock(store, { orderId, paymentId }) {
  if (orderId) store.inFlightOrders.delete(orderId);
  if (paymentId) store.inFlightPayments.delete(paymentId);
}

/**
 * Acquire an idempotency & concurrency lock across memory, file-backed store, or Redis REST.
 */
export async function acquireDurablePaymentLock({ orderId, paymentId }) {
  const store = getProcessedStore();
  const backend = getStoreBackendName();

  if (backend === "file") {
    hydrateFileStoreSync(store);
  }

  // Reserve synchronously before any async I/O to eliminate in-process TOCTOU races
  const localLock = reserveInMemoryLock(store, { orderId, paymentId });
  if (!localLock.ok) {
    return localLock;
  }

  if (backend !== "redis") {
    return { ok: true };
  }

  try {
    const checkCmds = [];
    if (orderId) checkCmds.push(["GET", `processed:order:${orderId}`]);
    if (paymentId) checkCmds.push(["GET", `processed:payment:${paymentId}`]);

    if (checkCmds.length > 0) {
      const processedResults = await runRedisPipeline(checkCmds);
      if (processedResults.some(Boolean)) {
        releaseInMemoryLock(store, { orderId, paymentId });
        return { ok: false, reason: "duplicate" };
      }
    }

    const orderLockKey = orderId ? `lock:order:${orderId}` : null;
    const paymentLockKey = paymentId ? `lock:payment:${paymentId}` : null;

    const lockKeys = [];
    const lockCmds = [];
    if (orderLockKey) {
      lockKeys.push(orderLockKey);
      lockCmds.push([
        "SET",
        orderLockKey,
        "1",
        "PX",
        String(IN_FLIGHT_LOCK_TTL_MS),
        "NX",
      ]);
    }
    if (paymentLockKey) {
      lockKeys.push(paymentLockKey);
      lockCmds.push([
        "SET",
        paymentLockKey,
        "1",
        "PX",
        String(IN_FLIGHT_LOCK_TTL_MS),
        "NX",
      ]);
    }

    if (lockCmds.length > 0) {
      const lockResults = await runRedisPipeline(lockCmds);
      if (lockResults.some((res) => res !== "OK")) {
        const acquiredKeys = lockKeys.filter((_, idx) => lockResults[idx] === "OK");
        if (acquiredKeys.length > 0) {
          await runRedisPipeline([["DEL", ...acquiredKeys]]).catch(() => {});
        }
        releaseInMemoryLock(store, { orderId, paymentId });
        return { ok: false, reason: "in_flight" };
      }
    }

    // Re-check processed keys after acquiring locks to guard against race with completion
    if (checkCmds.length > 0) {
      const recheck = await runRedisPipeline(checkCmds);
      if (recheck.some(Boolean)) {
        const delCmds = [];
        if (orderLockKey) delCmds.push(["DEL", orderLockKey]);
        if (paymentLockKey) delCmds.push(["DEL", paymentLockKey]);
        if (delCmds.length > 0) {
          await runRedisPipeline(delCmds).catch(() => {});
        }
        releaseInMemoryLock(store, { orderId, paymentId });
        return { ok: false, reason: "duplicate" };
      }
    }

    return { ok: true };
  } catch (error) {
    releaseInMemoryLock(store, { orderId, paymentId });
    throw error;
  }
}

export async function releaseDurablePaymentLock({ orderId, paymentId }) {
  const store = getProcessedStore();
  releaseInMemoryLock(store, { orderId, paymentId });

  if (getStoreBackendName() === "redis") {
    const keys = [];
    if (orderId) keys.push(`lock:order:${orderId}`);
    if (paymentId) keys.push(`lock:payment:${paymentId}`);
    if (keys.length > 0) {
      await runRedisPipeline([["DEL", ...keys]]).catch(() => {});
    }
  }
}

export async function markDurablePaymentProcessed({
  orderId,
  paymentId,
  order = null,
}) {
  const store = getProcessedStore();
  const backend = getStoreBackendName();
  const now = Date.now();

  const applyProcessed = (targetStore, { releaseInFlight = true } = {}) => {
    if (orderId) {
      if (releaseInFlight) targetStore.inFlightOrders.delete(orderId);
      setBoundedEntry(targetStore.orderIds, orderId, now, MAX_PROCESSED_ENTRIES);
    }
    if (paymentId) {
      if (releaseInFlight) targetStore.inFlightPayments.delete(paymentId);
      setBoundedEntry(
        targetStore.paymentIds,
        paymentId,
        now,
        MAX_PROCESSED_ENTRIES
      );
    }
    if (order && order.id) {
      setBoundedEntry(
        targetStore.verifiedOrders,
        order.id,
        order,
        MAX_STORED_ORDERS
      );
      if (order.razorpayOrderId) {
        setBoundedEntry(
          targetStore.orderByRazorpayId,
          order.razorpayOrderId,
          order.id,
          MAX_STORED_ORDERS
        );
        targetStore.pendingOrders.delete(order.razorpayOrderId);
      }
      if (order.orderNumber) {
        setBoundedEntry(
          targetStore.orderByNumber,
          order.orderNumber,
          order.id,
          MAX_STORED_ORDERS
        );
      }
    }
  };

  if (backend === "file") {
    await enqueueFileMutation((targetStore) => {
      applyProcessed(targetStore, { releaseInFlight: false });
    });
    if (orderId) store.inFlightOrders.delete(orderId);
    if (paymentId) store.inFlightPayments.delete(paymentId);
    return;
  }

  applyProcessed(store);

  if (backend === "redis") {
    const cmds = [];
    if (orderId) {
      cmds.push([
        "SET",
        `processed:order:${orderId}`,
        String(now),
        "EX",
        String(PROCESSED_RECORD_TTL_SEC),
      ]);
      cmds.push(["DEL", `lock:order:${orderId}`]);
    }
    if (paymentId) {
      cmds.push([
        "SET",
        `processed:payment:${paymentId}`,
        String(now),
        "EX",
        String(PROCESSED_RECORD_TTL_SEC),
      ]);
      cmds.push(["DEL", `lock:payment:${paymentId}`]);
    }
    if (order && order.id) {
      const serialized = JSON.stringify(order);
      cmds.push([
        "SET",
        `verified:order:${order.id}`,
        serialized,
        "EX",
        String(PROCESSED_RECORD_TTL_SEC),
      ]);
      if (order.razorpayOrderId) {
        cmds.push([
          "SET",
          `verified:rzp_order:${order.razorpayOrderId}`,
          serialized,
          "EX",
          String(PROCESSED_RECORD_TTL_SEC),
        ]);
        cmds.push(["DEL", `pending:order:${order.razorpayOrderId}`]);
      }
      if (order.orderNumber) {
        cmds.push([
          "SET",
          `verified:order_number:${order.orderNumber}`,
          serialized,
          "EX",
          String(PROCESSED_RECORD_TTL_SEC),
        ]);
      }
    }
    if (cmds.length > 0) {
      await runRedisPipeline(cmds);
    }
  }
}

export async function savePendingOrder(pendingOrder) {
  if (!pendingOrder?.razorpayOrderId) return;
  const store = getProcessedStore();
  const backend = getStoreBackendName();

  if (backend === "file") {
    await enqueueFileMutation((targetStore) => {
      setBoundedEntry(
        targetStore.pendingOrders,
        pendingOrder.razorpayOrderId,
        pendingOrder,
        MAX_STORED_ORDERS
      );
    });
    return;
  }

  setBoundedEntry(
    store.pendingOrders,
    pendingOrder.razorpayOrderId,
    pendingOrder,
    MAX_STORED_ORDERS
  );

  if (backend === "redis") {
    await runRedisPipeline([
      [
        "SET",
        `pending:order:${pendingOrder.razorpayOrderId}`,
        JSON.stringify(pendingOrder),
        "EX",
        String(PENDING_ORDER_TTL_SEC),
      ],
    ]);
  }
}

export async function getPendingOrder(razorpayOrderId) {
  if (!razorpayOrderId) return null;
  const store = getProcessedStore();
  const backend = getStoreBackendName();

  if (backend === "file") {
    hydrateFileStoreSync(store);
  }

  if (backend === "redis") {
    const [raw] = await runRedisPipeline([
      ["GET", `pending:order:${razorpayOrderId}`],
    ]);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  return store.pendingOrders.get(razorpayOrderId) || null;
}

export async function getVerifiedOrder(orderIdentifier) {
  if (!orderIdentifier) return null;
  const store = getProcessedStore();
  const backend = getStoreBackendName();

  if (backend === "file") {
    hydrateFileStoreSync(store);
  }

  if (backend === "redis") {
    const keys = [
      ["GET", `verified:order:${orderIdentifier}`],
      ["GET", `verified:rzp_order:${orderIdentifier}`],
      ["GET", `verified:order_number:${orderIdentifier}`],
    ];
    const results = await runRedisPipeline(keys);
    const raw = results.find(Boolean);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  if (store.verifiedOrders.has(orderIdentifier)) {
    return store.verifiedOrders.get(orderIdentifier);
  }
  const mappedId =
    store.orderByRazorpayId.get(orderIdentifier) ||
    store.orderByNumber.get(orderIdentifier);
  if (mappedId && store.verifiedOrders.has(mappedId)) {
    return store.verifiedOrders.get(mappedId);
  }
  return null;
}

export async function recordPaymentFailure({
  razorpayOrderId,
  razorpayPaymentId,
  reason = "Payment failed",
}) {
  if (!razorpayOrderId) return;
  const store = getProcessedStore();
  const backend = getStoreBackendName();

  const updatePending = (targetStore) => {
    const existing = targetStore.pendingOrders.get(razorpayOrderId);
    if (existing) {
      setBoundedEntry(
        targetStore.pendingOrders,
        razorpayOrderId,
        {
          ...existing,
          lastFailedPaymentId: razorpayPaymentId || existing.lastFailedPaymentId,
          lastFailureReason: String(reason).slice(0, 200),
          lastFailedAt: new Date().toISOString(),
        },
        MAX_STORED_ORDERS
      );
    }
  };

  if (backend === "file") {
    await enqueueFileMutation(updatePending);
    return;
  }

  if (backend === "redis") {
    const existing = await getPendingOrder(razorpayOrderId);
    if (existing) {
      await savePendingOrder({
        ...existing,
        lastFailedPaymentId: razorpayPaymentId || existing.lastFailedPaymentId,
        lastFailureReason: String(reason).slice(0, 200),
        lastFailedAt: new Date().toISOString(),
      });
    }
    return;
  }

  updatePending(store);
}
