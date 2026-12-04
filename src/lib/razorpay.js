import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { getProcessedStore, setBoundedEntry } from "@/lib/order-store";

const ORDER_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const RECEIPT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_RECEIPT_COOKIE_ENTRIES = 10;
const ORDER_TOKEN_DOMAIN = "shop:order-integrity:v1";
const RECEIPT_TOKEN_DOMAIN = "shop:order-receipt:v1";

export const RECEIPT_COOKIE_NAME = "shop_receipt_access";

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

export function getRazorpayWebhookSecret() {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();

  if (
    !webhookSecret ||
    webhookSecret.includes("your_razorpay_webhook_secret_here")
  ) {
    const configError = new Error(
      "Razorpay webhook secret is not configured on the server."
    );
    configError.statusCode = 503;
    throw configError;
  }

  return webhookSecret;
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
    .sort(
      (a, b) =>
        a.variantId.localeCompare(b.variantId) || a.quantity - b.quantity
    );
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

function deriveDomainKey(keySecret, domain) {
  return crypto.createHmac("sha256", keySecret).update(domain).digest();
}

function timingSafeHexEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string") {
    return false;
  }
  const providedBuffer = Buffer.from(provided, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (providedBuffer.length !== expectedBuffer.length) return false;
  return crypto.timingSafeEqual(providedBuffer, expectedBuffer);
}

function signOrderIntegrityPayload({
  razorpayOrderId,
  amountInPaise,
  items,
  customer,
  expiresAt,
}) {
  const { keySecret } = getRazorpayCredentials();
  const tokenKey = deriveDomainKey(keySecret, ORDER_TOKEN_DOMAIN);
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
  if (!/^\d+$/.test(parts[1])) return false;

  const expiresAt = Number(parts[1]);
  const providedSig = parts[2];
  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt < Date.now() ||
    !providedSig
  ) {
    return false;
  }

  const expected = signOrderIntegrityPayload({
    razorpayOrderId,
    amountInPaise,
    items,
    customer,
    expiresAt,
  });

  return timingSafeHexEqual(providedSig, expected);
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

  return timingSafeHexEqual(signature, expectedSignature);
}

export function verifyRazorpayWebhookSignature({ rawBody, signature }) {
  if (
    typeof rawBody !== "string" ||
    typeof signature !== "string" ||
    !rawBody ||
    !signature
  ) {
    return false;
  }

  const webhookSecret = getRazorpayWebhookSecret();
  const expectedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("hex");

  return timingSafeHexEqual(signature.trim(), expectedSignature);
}

function signReceiptEntry({ id, rzpId, exp }) {
  const { keySecret } = getRazorpayCredentials();
  const receiptKey = deriveDomainKey(keySecret, RECEIPT_TOKEN_DOMAIN);
  return crypto
    .createHmac("sha256", receiptKey)
    .update(`${id}|${rzpId}|${exp}`)
    .digest("hex");
}

function parseReceiptCookieEntries(cookieValue) {
  if (typeof cookieValue !== "string" || !cookieValue.trim()) return [];
  try {
    const parsed = JSON.parse(cookieValue);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter(
      (entry) =>
        entry &&
        typeof entry.id === "string" &&
        typeof entry.rzpId === "string" &&
        Number.isSafeInteger(entry.exp) &&
        entry.exp >= now &&
        typeof entry.sig === "string" &&
        timingSafeHexEqual(entry.sig, signReceiptEntry(entry))
    );
  } catch {
    return [];
  }
}

export function buildUpdatedReceiptCookieValue(
  existingCookieValue,
  { orderId, razorpayOrderId }
) {
  const existing = parseReceiptCookieEntries(existingCookieValue).filter(
    (entry) => entry.id !== orderId && entry.rzpId !== razorpayOrderId
  );
  const exp = Date.now() + RECEIPT_TOKEN_TTL_MS;
  const nextEntry = {
    id: orderId,
    rzpId: razorpayOrderId,
    exp,
    sig: signReceiptEntry({ id: orderId, rzpId: razorpayOrderId, exp }),
  };
  const nextList = [nextEntry, ...existing].slice(
    0,
    MAX_RECEIPT_COOKIE_ENTRIES
  );
  return JSON.stringify(nextList);
}

export function hasValidReceiptCookieAccess(cookieValue, targetIdentifier) {
  if (!targetIdentifier || typeof targetIdentifier !== "string") return false;
  const entries = parseReceiptCookieEntries(cookieValue);
  return entries.some(
    (entry) =>
      entry.id === targetIdentifier || entry.rzpId === targetIdentifier
  );
}

function isHttpsRequest(request) {
  try {
    const forwardedProto = request?.headers?.get?.("x-forwarded-proto") || "";
    if (forwardedProto.split(",")[0].trim().toLowerCase() === "https") {
      return true;
    }
    if (request?.url && new URL(request.url).protocol === "https:") {
      return true;
    }
  } catch {
    // Ignore malformed URLs in tests
  }
  return false;
}

export function attachReceiptCookie(response, request, order) {
  if (!response || !order?.id || !order?.razorpayOrderId) return response;
  try {
    const existing = request?.cookies?.get?.(RECEIPT_COOKIE_NAME)?.value || "";
    const nextValue = buildUpdatedReceiptCookieValue(existing, {
      orderId: order.id,
      razorpayOrderId: order.razorpayOrderId,
    });
    response.cookies.set(RECEIPT_COOKIE_NAME, nextValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttpsRequest(request),
      path: "/",
      maxAge: Math.floor(RECEIPT_TOKEN_TTL_MS / 1000),
    });
  } catch {
    // Non-fatal if cookie signing/setting is unavailable
  }
  return response;
}

export function buildVerifiedOrder({
  razorpayOrderId,
  razorpayPaymentId,
  paymentMethod = "razorpay",
  summary,
  items,
  customer,
  verifiedVia = "checkout",
}) {
  const now = new Date().toISOString();
  const shortSuffix = crypto
    .createHash("sha256")
    .update(razorpayOrderId)
    .digest("hex")
    .slice(0, 6)
    .toUpperCase();

  return {
    id: `ord_${razorpayOrderId}`,
    orderNumber: `ORD-${shortSuffix}`,
    razorpayOrderId,
    razorpayPaymentId,
    paymentMethod: paymentMethod || "razorpay",
    status: "paid",
    verifiedVia,
    verifiedAt: now,
    createdAt: now,
    currencyCode: summary.currencyCode,
    totalQuantity: summary.totalQuantity,
    subtotalAmount: summary.subtotalAmount,
    shippingAmount: summary.shippingAmount,
    totalAmount: summary.totalAmount,
    items,
    customer,
  };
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
      ? error?.message === "Razorpay webhook secret is not configured on the server."
        ? "Razorpay webhook secret is not configured on the server."
        : "Payment gateway is not configured on the server."
      : statusCode === 401
        ? "Payment gateway authentication failed. Please verify server configuration."
        : fallbackMessage;

  return NextResponse.json(
    { ok: false, error: publicMessage },
    { status: statusCode }
  );
}
