import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { calculateAuthoritativeCart } from "@/lib/pricing";
import {
  createRazorpayClient,
  getCorsHeaders,
  isDuplicatePaymentOrOrder,
  jsonWithCors,
  markPaymentAndOrderProcessed,
  validateCustomerPayload,
  verifyOrderIntegrityToken,
  verifyRazorpaySignature,
} from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS(request) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonWithCors(
        request,
        { ok: false, error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const razorpayOrderId = String(body?.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body?.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body?.razorpay_signature || "").trim();
    const orderToken = String(body?.orderToken || "").trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonWithCors(
        request,
        {
          ok: false,
          error:
            "Incomplete payment verification details received from Razorpay.",
        },
        { status: 400 }
      );
    }

    if (
      isDuplicatePaymentOrOrder({
        orderId: razorpayOrderId,
        paymentId: razorpayPaymentId,
      })
    ) {
      return jsonWithCors(
        request,
        {
          ok: false,
          duplicate: true,
          error: "This payment has already been verified and recorded.",
        },
        { status: 409 }
      );
    }

    const signatureValid = verifyRazorpaySignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
    });

    if (!signatureValid) {
      return jsonWithCors(
        request,
        {
          ok: false,
          error:
            "Payment signature verification failed. Order was not confirmed.",
        },
        { status: 400 }
      );
    }

    const customerCheck = validateCustomerPayload(body?.customer);
    if (!customerCheck.ok) {
      return jsonWithCors(
        request,
        { ok: false, error: customerCheck.error },
        { status: 400 }
      );
    }

    const cartCalc = calculateAuthoritativeCart(body?.items);
    if (!cartCalc.ok) {
      return jsonWithCors(
        request,
        { ok: false, error: cartCalc.error },
        { status: 400 }
      );
    }

    const tokenValid = verifyOrderIntegrityToken(orderToken, {
      razorpayOrderId,
      amountInPaise: cartCalc.amountInPaise,
      items: cartCalc.items,
    });

    if (!tokenValid) {
      return jsonWithCors(
        request,
        {
          ok: false,
          error:
            "Order integrity check failed. Cart contents did not match the created Razorpay order.",
        },
        { status: 400 }
      );
    }

    // Confirm authoritative payment state directly with Razorpay API
    const { client } = createRazorpayClient();
    const payment = await client.payments.fetch(razorpayPaymentId);

    if (
      !payment ||
      payment.order_id !== razorpayOrderId ||
      Number(payment.amount) !== cartCalc.amountInPaise ||
      payment.currency !== cartCalc.currencyCode ||
      !["captured", "authorized"].includes(payment.status)
    ) {
      return jsonWithCors(
        request,
        {
          ok: false,
          error:
            "Razorpay payment status or amount did not match the authorized order.",
        },
        { status: 400 }
      );
    }

    markPaymentAndOrderProcessed({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
    });

    const now = new Date().toISOString();
    const shortSuffix = crypto
      .createHash("sha256")
      .update(razorpayOrderId)
      .digest("hex")
      .slice(0, 6)
      .toUpperCase();

    const verifiedOrder = {
      id: `ord_${razorpayOrderId}`,
      orderNumber: `ORD-${shortSuffix}`,
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: payment.method || "razorpay",
      status: "paid",
      verifiedAt: now,
      createdAt: now,
      currencyCode: cartCalc.currencyCode,
      totalQuantity: cartCalc.totalQuantity,
      subtotalAmount: cartCalc.subtotalAmount,
      shippingAmount: cartCalc.shippingAmount,
      totalAmount: cartCalc.totalAmount,
      items: cartCalc.items,
      customer: customerCheck.customer,
    };

    return jsonWithCors(
      request,
      { ok: true, order: verifiedOrder },
      { status: 200 }
    );
  } catch (error) {
    const statusCode =
      typeof error?.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 600
        ? error.statusCode
        : 500;
    const rawDescription =
      error?.error?.description ||
      error?.message ||
      "Payment verification failed on the server.";

    console.error("[Razorpay verify-payment]", {
      statusCode,
      code: error?.error?.code,
      description: rawDescription,
    });

    const message =
      statusCode === 401
        ? "Razorpay authentication failed. Please verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in your server environment and restart."
        : rawDescription;

    return jsonWithCors(
      request,
      { ok: false, error: message },
      { status: statusCode }
    );
  }
}
