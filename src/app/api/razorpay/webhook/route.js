import { NextResponse } from "next/server";
import {
  acquireDurablePaymentLock,
  getPendingOrder,
  markDurablePaymentProcessed,
  recordPaymentFailure,
  releaseDurablePaymentLock,
} from "@/lib/order-store";
import {
  buildVerifiedOrder,
  createRazorpayClient,
  handleRazorpayRouteError,
  readBoundedTextBody,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_WEBHOOK_BODY_BYTES = 256 * 1024;

export async function POST(request) {
  let lockTarget = null;

  try {
    const rawResult = await readBoundedTextBody(request, MAX_WEBHOOK_BODY_BYTES);
    if (!rawResult.ok) return rawResult.response;
    const rawBody = rawResult.rawBody;
    const signature = request.headers.get("x-razorpay-signature") || "";

    if (!signature.trim()) {
      return NextResponse.json(
        { ok: false, error: "Missing Razorpay webhook signature." },
        { status: 400 }
      );
    }

    const validSignature = verifyRazorpayWebhookSignature({
      rawBody,
      signature,
    });
    if (!validSignature) {
      return NextResponse.json(
        { ok: false, error: "Invalid Razorpay webhook signature." },
        { status: 400 }
      );
    }

    let event;
    try {
      event = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON webhook payload." },
        { status: 400 }
      );
    }

    if (!event || typeof event !== "object" || Array.isArray(event)) {
      return NextResponse.json(
        { ok: false, error: "Invalid webhook payload." },
        { status: 400 }
      );
    }

    const eventName = String(event.event || "").trim();
    const paymentEntity = event.payload?.payment?.entity || null;
    const orderEntity = event.payload?.order?.entity || null;

    if (eventName === "payment.failed") {
      const razorpayOrderId = String(
        paymentEntity?.order_id || orderEntity?.id || ""
      ).trim();
      const razorpayPaymentId = String(paymentEntity?.id || "").trim();
      await recordPaymentFailure({
        razorpayOrderId,
        razorpayPaymentId,
        reason:
          paymentEntity?.error_description ||
          paymentEntity?.error_reason ||
          "Payment failed",
      });
      return NextResponse.json(
        { ok: true, event: eventName, recordedFailure: true },
        { status: 200 }
      );
    }

    if (eventName !== "payment.captured" && eventName !== "order.paid") {
      return NextResponse.json(
        { ok: true, event: eventName, ignored: true },
        { status: 200 }
      );
    }

    const razorpayOrderId = String(
      paymentEntity?.order_id || orderEntity?.id || ""
    ).trim();
    const razorpayPaymentId = String(paymentEntity?.id || "").trim();

    if (!razorpayOrderId || !razorpayPaymentId) {
      return NextResponse.json(
        { ok: false, error: "Webhook payload missing order or payment ID." },
        { status: 400 }
      );
    }

    const lock = await acquireDurablePaymentLock({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
    });
    if (!lock.ok) {
      if (lock.reason === "duplicate") {
        return NextResponse.json(
          { ok: true, duplicate: true },
          { status: 200 }
        );
      }
      return NextResponse.json(
        {
          ok: false,
          error: "Payment verification is currently in progress.",
        },
        { status: 409 }
      );
    }
    lockTarget = { orderId: razorpayOrderId, paymentId: razorpayPaymentId };

    // Re-fetch payment from Razorpay API for authoritative verification when credentials are available
    let authoritativePayment = paymentEntity;
    try {
      const { client } = createRazorpayClient();
      const fetched = await client.payments.fetch(razorpayPaymentId);
      if (fetched) {
        authoritativePayment = fetched;
      }
    } catch (fetchError) {
      // Surface credential/auth errors; allow webhook entity if paymentEntity is already captured
      if (fetchError?.statusCode === 503 || fetchError?.statusCode === 401) {
        throw fetchError;
      }
    }

    if (
      !authoritativePayment ||
      authoritativePayment.order_id !== razorpayOrderId ||
      authoritativePayment.status !== "captured"
    ) {
      return NextResponse.json(
        {
          ok: false,
          error: "Payment was not in captured state for this order.",
        },
        { status: 400 }
      );
    }

    const pendingOrder = await getPendingOrder(razorpayOrderId);
    let verifiedOrder = null;

    if (pendingOrder) {
      if (
        Number(authoritativePayment.amount) !== pendingOrder.amountInPaise ||
        authoritativePayment.currency !== pendingOrder.currencyCode
      ) {
        return NextResponse.json(
          {
            ok: false,
            error: "Captured payment amount or currency did not match order.",
          },
          { status: 400 }
        );
      }

      verifiedOrder = buildVerifiedOrder({
        razorpayOrderId,
        razorpayPaymentId,
        paymentMethod: authoritativePayment.method || "razorpay",
        summary: {
          currencyCode: pendingOrder.currencyCode,
          totalQuantity: pendingOrder.totalQuantity,
          subtotalAmount: pendingOrder.subtotalAmount,
          shippingAmount: pendingOrder.shippingAmount,
          totalAmount: pendingOrder.totalAmount,
        },
        items: pendingOrder.items,
        customer: pendingOrder.customer,
        verifiedVia: "webhook",
      });
    }

    await markDurablePaymentProcessed({
      orderId: razorpayOrderId,
      paymentId: razorpayPaymentId,
      order: verifiedOrder,
    });
    lockTarget = null;

    return NextResponse.json(
      {
        ok: true,
        reconciled: Boolean(verifiedOrder),
        ...(verifiedOrder ? { orderId: verifiedOrder.id } : {}),
      },
      { status: 200 }
    );
  } catch (error) {
    return handleRazorpayRouteError(
      "webhook",
      error,
      "Unable to process Razorpay webhook."
    );
  } finally {
    if (lockTarget) {
      await releaseDurablePaymentLock(lockTarget);
    }
  }
}
