import { NextResponse } from "next/server";
import {
  acquireDurablePaymentLock,
  getVerifiedOrder,
  markDurablePaymentProcessed,
  releaseDurablePaymentLock,
} from "@/lib/order-store";
import { calculateAuthoritativeCart } from "@/lib/pricing";
import {
  attachReceiptCookie,
  buildVerifiedOrder,
  createRazorpayClient,
  handleRazorpayRouteError,
  verifyOrderIntegrityToken,
  verifyRazorpaySignature,
} from "@/lib/razorpay";
import { validateCustomerPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  let lockTarget = null;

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

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }

    const razorpayOrderId = String(body.razorpay_order_id || "").trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || "").trim();
    const razorpaySignature = String(body.razorpay_signature || "").trim();
    const orderToken = String(body.orderToken || "").trim();

    if (
      !razorpayOrderId ||
      !razorpayPaymentId ||
      !razorpaySignature ||
      !orderToken
    ) {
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

    const customerCheck = validateCustomerPayload(body.customer);
    if (!customerCheck.ok) {
      return NextResponse.json(
        { ok: false, error: customerCheck.error },
        { status: 400 }
      );
    }

    const cartCalc = calculateAuthoritativeCart(body.items);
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

    const lock = await acquireDurablePaymentLock({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
    });
    if (!lock.ok) {
      let existingOrder =
        lock.reason === "duplicate"
          ? await getVerifiedOrder(razorpayOrderId)
          : null;

      if (lock.reason === "duplicate" && !existingOrder) {
        const { client } = createRazorpayClient();
        const fetched = await client.payments.fetch(razorpayPaymentId);
        if (
          fetched &&
          fetched.order_id === razorpayOrderId &&
          Number(fetched.amount) === cartCalc.amountInPaise &&
          fetched.currency === cartCalc.currencyCode &&
          fetched.status === "captured"
        ) {
          existingOrder = buildVerifiedOrder({
            razorpayOrderId,
            razorpayPaymentId,
            paymentMethod: fetched.method || "razorpay",
            summary: {
              currencyCode: cartCalc.currencyCode,
              totalQuantity: cartCalc.totalQuantity,
              subtotalAmount: cartCalc.subtotalAmount,
              shippingAmount: cartCalc.shippingAmount,
              totalAmount: cartCalc.totalAmount,
            },
            items: cartCalc.items,
            customer: customerCheck.customer,
            verifiedVia: "checkout",
          });
          await markDurablePaymentProcessed({
            orderId: razorpayOrderId,
            paymentId: razorpayPaymentId,
            order: existingOrder,
          });
        }
      }

      const dupResponse = NextResponse.json(
        {
          ok: false,
          duplicate: lock.reason === "duplicate",
          error:
            lock.reason === "in_flight"
              ? "Payment verification is already in progress."
              : "This payment has already been verified and recorded.",
          ...(existingOrder ? { order: existingOrder } : {}),
        },
        { status: 409 }
      );
      if (existingOrder) {
        attachReceiptCookie(dupResponse, request, existingOrder);
      }
      return dupResponse;
    }
    lockTarget = { orderId: razorpayOrderId, paymentId: razorpayPaymentId };

    // Confirm authoritative captured payment state directly with Razorpay API
    const { client } = createRazorpayClient();
    let payment = await client.payments.fetch(razorpayPaymentId);

    if (
      payment &&
      payment.order_id === razorpayOrderId &&
      Number(payment.amount) === cartCalc.amountInPaise &&
      payment.currency === cartCalc.currencyCode &&
      payment.status === "authorized"
    ) {
      payment = await client.payments.capture(
        razorpayPaymentId,
        cartCalc.amountInPaise,
        cartCalc.currencyCode
      );
    }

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

    const verifiedOrder = buildVerifiedOrder({
      razorpayOrderId,
      razorpayPaymentId,
      paymentMethod: payment.method || "razorpay",
      summary: {
        currencyCode: cartCalc.currencyCode,
        totalQuantity: cartCalc.totalQuantity,
        subtotalAmount: cartCalc.subtotalAmount,
        shippingAmount: cartCalc.shippingAmount,
        totalAmount: cartCalc.totalAmount,
      },
      items: cartCalc.items,
      customer: customerCheck.customer,
      verifiedVia: "checkout",
    });

    await markDurablePaymentProcessed({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      order: verifiedOrder,
    });
    lockTarget = null;

    const response = NextResponse.json(
      { ok: true, order: verifiedOrder },
      { status: 200 }
    );
    return attachReceiptCookie(response, request, verifiedOrder);
  } catch (error) {
    return handleRazorpayRouteError(
      "verify-payment",
      error,
      "Payment verification failed on the server."
    );
  } finally {
    if (lockTarget) {
      await releaseDurablePaymentLock(lockTarget);
    }
  }
}
