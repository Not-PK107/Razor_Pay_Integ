import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { calculateAuthoritativeCart } from "@/lib/pricing";
import {
  createOrderIntegrityToken,
  createRazorpayClient,
  getCorsHeaders,
  jsonWithCors,
  validateCustomerPayload,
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

    let razorpayBundle;
    try {
      razorpayBundle = createRazorpayClient();
    } catch (configError) {
      return jsonWithCors(
        request,
        {
          ok: false,
          error:
            configError?.message ||
            "Payment gateway is not configured on the server.",
        },
        { status: 503 }
      );
    }

    const { client, keyId } = razorpayBundle;
    const receipt = `rcpt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;

    const razorpayOrder = await client.orders.create({
      amount: cartCalc.amountInPaise,
      currency: cartCalc.currencyCode,
      receipt,
      notes: {
        customerName: customerCheck.customer.fullName.slice(0, 60),
        customerEmail: customerCheck.customer.email.slice(0, 60),
        itemCount: String(cartCalc.totalQuantity),
      },
    });

    const orderToken = createOrderIntegrityToken({
      razorpayOrderId: razorpayOrder.id,
      amountInPaise: cartCalc.amountInPaise,
      items: cartCalc.items,
    });

    return jsonWithCors(
      request,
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
    const statusCode =
      typeof error?.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 600
        ? error.statusCode
        : 500;
    const rawDescription =
      error?.error?.description ||
      error?.message ||
      "Unable to initialize Razorpay order. Please try again.";

    console.error("[Razorpay create-order]", {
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
