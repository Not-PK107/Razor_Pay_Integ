import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { savePendingOrder } from "@/lib/order-store";
import { calculateAuthoritativeCart } from "@/lib/pricing";
import {
  createOrderIntegrityToken,
  createRazorpayClient,
  handleRazorpayRouteError,
  parseJsonObjectBody,
} from "@/lib/razorpay";
import { validateCustomerPayload } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const parsed = await parseJsonObjectBody(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.body;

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
      customer: customerCheck.customer,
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
      customer: customerCheck.customer,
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
