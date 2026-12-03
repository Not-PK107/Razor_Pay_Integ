import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

const PROCESSED_STORE_KEY = "__shopVerifiedRazorpayStore";

function getProcessedStore() {
  if (!globalThis[PROCESSED_STORE_KEY]) {
    globalThis[PROCESSED_STORE_KEY] = {
      paymentIds: new Set(),
      orderIds: new Set(),
    };
  }
  return globalThis[PROCESSED_STORE_KEY];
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

export function createOrderIntegrityToken({
  razorpayOrderId,
  amountInPaise,
  items,
  customer,
}) {
  const { keySecret } = getRazorpayCredentials();
  const payload = JSON.stringify({
    razorpayOrderId,
    amountInPaise,
    items: canonicalizeItems(items),
    customer: canonicalizeCustomer(customer),
  });
  return crypto.createHmac("sha256", keySecret).update(payload).digest("hex");
}

export function verifyOrderIntegrityToken(
  token,
  { razorpayOrderId, amountInPaise, items, customer }
) {
  if (typeof token !== "string" || !token) return false;
  const expected = createOrderIntegrityToken({
    razorpayOrderId,
    amountInPaise,
    items,
    customer,
  });

  const providedBuffer = Buffer.from(token, "utf8");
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

export function markPaymentAndOrderProcessed({ orderId, paymentId }) {
  const store = getProcessedStore();
  if (orderId) store.orderIds.add(orderId);
  if (paymentId) store.paymentIds.add(paymentId);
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
