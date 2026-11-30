import "server-only";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import Razorpay from "razorpay";

export function getCorsHeaders(request) {
  const configuredOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const requestOrigin = request?.headers?.get("origin");
  const allowOrigin = configuredOrigin || requestOrigin || "*";

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    ...(allowOrigin !== "*" ? { Vary: "Origin" } : {}),
  };
}

export function jsonWithCors(request, payload, init = {}) {
  return NextResponse.json(payload, {
    ...init,
    headers: {
      ...getCorsHeaders(request),
      ...(init.headers || {}),
    },
  });
}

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
    throw new Error(
      "Razorpay server credentials are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your environment."
    );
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
      variantId: String(item.variantId || item.merchandiseId || "").trim(),
      quantity: Number(item.quantity),
    }))
    .sort((a, b) => a.variantId.localeCompare(b.variantId));
}

export function createOrderIntegrityToken({
  razorpayOrderId,
  amountInPaise,
  items,
}) {
  const { keySecret } = getRazorpayCredentials();
  const payload = JSON.stringify({
    razorpayOrderId,
    amountInPaise,
    items: canonicalizeItems(items),
  });
  return crypto.createHmac("sha256", keySecret).update(payload).digest("hex");
}

export function verifyOrderIntegrityToken(
  token,
  { razorpayOrderId, amountInPaise, items }
) {
  if (typeof token !== "string" || !token) return false;
  const expected = createOrderIntegrityToken({
    razorpayOrderId,
    amountInPaise,
    items,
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

export function validateCustomerPayload(rawCustomer) {
  if (!rawCustomer || typeof rawCustomer !== "object") {
    return { ok: false, error: "Customer shipping details are required." };
  }

  const fullName = String(rawCustomer.fullName || "").trim();
  const email = String(rawCustomer.email || "").trim();
  const phone = String(rawCustomer.phone || "").trim();
  const addressLine1 = String(rawCustomer.addressLine1 || "").trim();
  const addressLine2 = String(rawCustomer.addressLine2 || "").trim();
  const city = String(rawCustomer.city || "").trim();
  const state = String(rawCustomer.state || "").trim();
  const postalCode = String(rawCustomer.postalCode || "").trim();
  const notes = String(rawCustomer.notes || "").trim().slice(0, 500);

  if (fullName.length < 2) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  const phoneDigits = phone.replace(/\D/g, "");
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    return { ok: false, error: "Please enter a valid 10-digit phone number." };
  }
  if (addressLine1.length < 5) {
    return { ok: false, error: "Please enter your street address." };
  }
  if (city.length < 2) {
    return { ok: false, error: "Please enter your city." };
  }
  if (state.length < 2) {
    return { ok: false, error: "Please enter your state." };
  }
  if (!/^[A-Za-z0-9\s-]{4,10}$/.test(postalCode)) {
    return { ok: false, error: "Please enter a valid postal / PIN code." };
  }

  return {
    ok: true,
    customer: {
      fullName,
      email,
      phone,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      notes,
    },
  };
}
