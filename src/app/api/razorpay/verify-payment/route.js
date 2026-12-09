import { NextResponse } from "next/server";
import {
  acquireDurablePaymentLock,
  getVerifiedOrder,
  markDurablePaymentProcessed,
  releaseDurablePaymentLock,
} from "@/lib/order-store";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  attachReceiptCookie,
  buildVerifiedOrder,
  createRazorpayClient,
  handleRazorpayRouteError,
  parseJsonObjectBody,
  validateCheckoutOrderPayload,
  verifyOrderIntegrityToken,
  verifyRazorpaySignature,
} from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const backfillPromises = new Map();

async function backfillDuplicateOrder({
  razorpayOrderId,
  razorpayPaymentId,
  cartCalc,
  customer,
}) {
  const existingPromise = backfillPromises.get(razorpayOrderId);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    const existing = await getVerifiedOrder(razorpayOrderId);
    if (existing) return existing;

    const { client } = createRazorpayClient();
    const fetched = await client.payments.fetch(razorpayPaymentId);
    if (
      !isPaymentMatchingOrder(fetched, {
        razorpayOrderId,
        cartCalc,
        status: "captured",
      })
    ) {
      return null;
    }

    const order = createCheckoutVerifiedOrder({
      razorpayOrderId,
      razorpayPaymentId,
      payment: fetched,
      cartCalc,
      customer,
    });
    await markDurablePaymentProcessed({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      order,
    });
    return order;
  })().finally(() => {
    backfillPromises.delete(razorpayOrderId);
  });

  backfillPromises.set(razorpayOrderId, promise);
  return promise;
}

function isPaymentMatchingOrder(payment, { razorpayOrderId, cartCalc, status }) {
  return Boolean(
    payment &&
      payment.order_id === razorpayOrderId &&
      Number(payment.amount) === cartCalc.amountInPaise &&
      payment.currency === cartCalc.currencyCode &&
      payment.status === status
  );
}

function createCheckoutVerifiedOrder({
  razorpayOrderId,
  razorpayPaymentId,
  payment,
  cartCalc,
  customer,
}) {
  return buildVerifiedOrder({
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
    customer,
    verifiedVia: "checkout",
  });
}

export async function POST(request) {
  let lockTarget = null;

  try {
    const rateCheck = enforceRateLimit(request, {
      keyPrefix: "verify-payment",
      limit: 30,
      windowMs: 60 * 1000,
    });
    if (!rateCheck.ok) return rateCheck.response;

    const parsed = await parseJsonObjectBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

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

    const validated = validateCheckoutOrderPayload(body);
    if (!validated.ok) return validated.response;
    const { customer, cartCalc } = validated;

    const tokenValid = verifyOrderIntegrityToken(orderToken, {
      razorpayOrderId,
      amountInPaise: cartCalc.amountInPaise,
      items: cartCalc.items,
      customer,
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
        existingOrder = await backfillDuplicateOrder({
          razorpayOrderId,
          razorpayPaymentId,
          cartCalc,
          customer,
        });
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
      isPaymentMatchingOrder(payment, {
        razorpayOrderId,
        cartCalc,
        status: "authorized",
      })
    ) {
      payment = await client.payments.capture(
        razorpayPaymentId,
        cartCalc.amountInPaise,
        cartCalc.currencyCode
      );
    }

    if (
      !isPaymentMatchingOrder(payment, {
        razorpayOrderId,
        cartCalc,
        status: "captured",
      })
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

    const verifiedOrder = createCheckoutVerifiedOrder({
      razorpayOrderId,
      razorpayPaymentId,
      payment,
      cartCalc,
      customer,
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
