import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { savePendingOrder } from "@/lib/order-store";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  createOrderIntegrityToken,
  createRazorpayClient,
  handleRazorpayRouteError,
  parseJsonObjectBody,
  validateCheckoutOrderPayload,
} from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const rateCheck = enforceRateLimit(request, {
      keyPrefix: "create-order",
      limit: 20,
      windowMs: 60 * 1000,
    });
    if (!rateCheck.ok) return rateCheck.response;

    const parsed = await parseJsonObjectBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

    const validated = validateCheckoutOrderPayload(body);
    if (!validated.ok) return validated.response;
    const { customer, cartCalc } = validated;

    const { client, keyId } = createRazorpayClient();
    const receipt = `rcpt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

    const razorpayOrder = await client.orders.create({
      amount: cartCalc.amountInPaise,
      currency: cartCalc.currencyCode,
      receipt,
      notes: {
        itemCount: String(cartCalc.totalQuantity),
      },
    });

    const orderToken = createOrderIntegrityToken({
      razorpayOrderId: razorpayOrder.id,
      amountInPaise: cartCalc.amountInPaise,
      items: cartCalc.items,
      customer,
    });

    await savePendingOrder({
      razorpayOrderId: razorpayOrder.id,
      amountInPaise: cartCalc.amountInPaise,
      currencyCode: cartCalc.currencyCode,
      totalQuantity: cartCalc.totalQuantity,
      subtotalAmount: cartCalc.subtotalAmount,
      shippingAmount: cartCalc.shippingAmount,
      totalAmount: cartCalc.totalAmount,
      items: cartCalc.items,
      customer,
      createdAt: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        ok: true,
        keyId,
        razorpayOrderId: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        receipt: razorpayOrder.receipt,
        orderToken,
        summary: {
          totalQuantity: cartCalc.totalQuantity,
          subtotalAmount: cartCalc.subtotalAmount,
          shippingAmount: cartCalc.shippingAmount,
          totalAmount: cartCalc.totalAmount,
          currencyCode: cartCalc.currencyCode,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    return handleRazorpayRouteError(
      "create-order",
      error,
      "Unable to initialize Razorpay order. Please try again."
    );
  }
}
