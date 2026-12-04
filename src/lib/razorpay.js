import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

const PROCESSED_STORE_KEY = "__shopVerifiedRazorpayStore";
const MAX_PROCESSED_ENTRIES = 10000;
const ORDER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const ORDER_TOKEN_DOMAIN = "shop:order-integrity:v1";

function getProcessedStore() {
  const existing = globalThis[PROCESSED_STORE_KEY];
  if (
    !existing ||
    !(existing.paymentIds instanceof Map) ||
    !(existing.orderIds instanceof Map) ||
    !(existing.inFlightOrders instanceof Set) ||
    !(existing.inFlightPayments instanceof Set)
  ) {
    globalThis[PROCESSED_STORE_KEY] = {
      paymentIds: new Map(),
      orderIds: new Map(),
      inFlightOrders: new Set(),
      inFlightPayments: new Set(),
    };
  }
  return globalThis[PROCESSED_STORE_KEY];
}

function setBoundedEntry(map, key, value) {
  if (!key) return;
  if (map.has(key)) {
    map.delete(key);
  }
  map.set(key, value);
  while (map.size > MAX_PROCESSED_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  if (
    !keyId ||
    !keySecret ||
    keyId.includes("your_key_id_here") ||
    keySecret.includes("your_razorpay_key_secret_here")
  ) {
    const configError = new Error(
      "Payment gateway is not configured on the server."
    );
    configError.statusCode = 503;
    throw configError;
  }

  return { keyId, keySecret };
}

export function createRazorpayClient() {
  const { keyId, keySecret } = getRazorpayCredentials();
  return {
    client: new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    }),
    keyId,
    keySecret,
  };
}

function canonicalizeItems(items = []) {
  return [...items]
    .map((item) => ({
      variantId: String(item.variantId || "").trim(),
      quantity: Number(item.quantity),
    }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));
}

function canonicalizeCustomer(customer = {}) {
  return {
    fullName: String(customer.fullName || "").trim(),
    email: String(customer.email || "").trim(),
    phone: String(customer.phone || "").trim(),
    addressLine1: String(customer.addressLine1 || "").trim(),
    addressLine2: String(customer.addressLine2 || "").trim(),
    city: String(customer.city || "").trim(),
    state: String(customer.state || "").trim(),
    postalCode: String(customer.postalCode || "").trim(),
    notes: String(customer.notes || "").trim(),
  };
}

function deriveOrderTokenKey(keySecret) {
  return crypto
    .createHmac("sha256", keySecret)
    .update(ORDER_TOKEN_DOMAIN)
    .digest();
}

function signOrderIntegrityPayload({
  razorpayOrderId,
  amountInPaise,
  items,
  customer,
  expiresAt,
}) {
  const { keySecret } = getRazorpayCredentials();
  const tokenKey = deriveOrderTokenKey(keySecret);
  const payload = JSON.stringify({
    razorpayOrderId,
    amountInPaise,
    items: canonicalizeItems(items),
    customer: canonicalizeCustomer(customer),
    expiresAt,
  });
  return crypto.createHmac("sha256", tokenKey).update(payload).digest("hex");
}

export function createOrderIntegrityToken({
  razorpayOrderId,
  amountInPaise,
  items,
  customer,
}) {
  const expiresAt = Date.now() + ORDER_TOKEN_TTL_MS;
  const signature = signOrderIntegrityPayload({
    razorpayOrderId,
    amountInPaise,
    items,
    customer,
    expiresAt,
  });
  return `v1.${expiresAt}.${signature}`;
}

export function verifyOrderIntegrityToken(
  token,
  { razorpayOrderId, amountInPaise, items, customer }
) {
  if (typeof token !== "string" || !token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;

  const expiresAt = Number(parts[1]);
  const providedSig = parts[2];
  if (!Number.isSafeInteger(expiresAt) || expiresAt < Date.now() || !providedSig) {
    return false;
  }

  const expected = signOrderIntegrityPayload({
    razorpayOrderId,
    amountInPaise,
    items,
    customer,
    expiresAt,
  });

  const providedBuffer = Buffer.from(providedSig, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (providedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

export function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  if (
    typeof orderId !== "string" ||
    typeof paymentId !== "string" ||
    typeof signature !== "string" ||
    !orderId ||
    !paymentId ||
    !signature
  ) {
    return false;
  }

  const { keySecret } = getRazorpayCredentials();
  const expectedSignature = crypto
    .createHmac("sha256", keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const providedBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expectedSignature, "utf8");
  if (providedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

export function isDuplicatePaymentOrOrder({ orderId, paymentId }) {
  const store = getProcessedStore();
  return store.orderIds.has(orderId) || store.paymentIds.has(paymentId);
}

/**
 * Synchronously reserve an order/payment pair before async Razorpay API calls
 * to prevent concurrent double-verification races.
 */
export function acquirePaymentProcessingLock({ orderId, paymentId }) {
  const store = getProcessedStore();
  if (store.orderIds.has(orderId) || store.paymentIds.has(paymentId)) {
    return { ok: false, reason: "duplicate" };
  }
  if (store.inFlightOrders.has(orderId) || store.inFlightPayments.has(paymentId)) {
    return { ok: false, reason: "in_flight" };
  }
  if (orderId) store.inFlightOrders.add(orderId);
  if (paymentId) store.inFlightPayments.add(paymentId);
  return { ok: true };
}

export function releasePaymentProcessingLock({ orderId, paymentId }) {
  const store = getProcessedStore();
  if (orderId) store.inFlightOrders.delete(orderId);
  if (paymentId) store.inFlightPayments.delete(paymentId);
}

export function markPaymentAndOrderProcessed({ orderId, paymentId }) {
  const store = getProcessedStore();
  const now = Date.now();
  if (orderId) {
    store.inFlightOrders.delete(orderId);
    setBoundedEntry(store.orderIds, orderId, now);
  }
  if (paymentId) {
    store.inFlightPayments.delete(paymentId);
    setBoundedEntry(store.paymentIds, paymentId, now);
  }
}

/**
 * Log Razorpay server error details internally and return a sanitized HTTP response.
 */
export function handleRazorpayRouteError(routeName, error, fallbackMessage) {
  const statusCode =
    typeof error?.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 600
      ? error.statusCode
      : 500;
  const rawDescription =
    error?.error?.description || error?.message || fallbackMessage;

  console.error(`[Razorpay ${routeName}]`, {
    statusCode,
    code: error?.error?.code,
    description: rawDescription,
  });

  const publicMessage =
    statusCode === 503
      ? "Payment gateway is not configured on the server."
      : statusCode === 401
        ? "Payment gateway authentication failed. Please verify server configuration."
        : fallbackMessage;

  return NextResponse.json(
    { ok: false, error: publicMessage },
    { status: statusCode }
  );
}
