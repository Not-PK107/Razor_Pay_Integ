import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { calculateAuthoritativeCart } from "@/lib/pricing";
import {
  createRazorpayClient,
  handleRazorpayRouteError,
  isDuplicatePaymentOrOrder,
  markPaymentAndOrderProcessed,
  verifyOrderIntegrityToken,
  verifyRazorpaySignature,
} from "@/lib/razorpay";
import { validateCustomerPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON request payload." },
        { status: 400 }
      );
    }

    const razorpayOrderId = String(body?.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body?.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body?.razorpay_signature || "").trim();
    const orderToken = String(body?.orderToken || "").trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Incomplete payment verification details received from Razorpay.",
        },
        { status: 400 }
      );
    }

    const signatureValid = verifyRazorpaySignature({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      signature: razorpaySignature,
    });

    if (!signatureValid) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Payment signature verification failed. Order was not confirmed.",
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
      return NextResponse.json(
        {
          ok: false,
          duplicate: true,
          error: "This payment has already been verified and recorded.",
        },
        { status: 409 }
      );
    }

    const customerCheck = validateCustomerPayload(body?.customer);
    if (!customerCheck.ok) {
      return NextResponse.json(
        { ok: false, error: customerCheck.error },
        { status: 400 }
      );
    }

    const cartCalc = calculateAuthoritativeCart(body?.items);
    if (!cartCalc.ok) {
      return NextResponse.json(
        { ok: false, error: cartCalc.error },
        { status: 400 }
      );
    }

    const tokenValid = verifyOrderIntegrityToken(orderToken, {
      razorpayOrderId,
      amountInPaise: cartCalc.amountInPaise,
      items: cartCalc.items,
      customer: customerCheck.customer,
    });

    if (!tokenValid) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Order integrity check failed. Order details did not match the created Razorpay order.",
        },
        { status: 400 }
      );
    }

    // Confirm authoritative captured payment state directly with Razorpay API
    const { client } = createRazorpayClient();
    const payment = await client.payments.fetch(razorpayPaymentId);

    if (
      !payment ||
      payment.order_id !== razorpayOrderId ||
      Number(payment.amount) !== cartCalc.amountInPaise ||
      payment.currency !== cartCalc.currencyCode ||
      payment.status !== "captured"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "Razorpay payment was not captured or did not match the authorized order.",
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

    return NextResponse.json(
      { ok: true, order: verifiedOrder },
      { status: 200 }
    );
  } catch (error) {
    return handleRazorpayRouteError(
      "verify-payment",
      error,
      "Payment verification failed on the server."
    );
  }
}
