import { NextResponse } from "next/server";
import { getVerifiedOrder } from "@/lib/order-store";
import { enforceRateLimit } from "@/lib/rate-limit";
import {
  handleRazorpayRouteError,
  hasValidReceiptCookieAccess,
  RECEIPT_COOKIE_NAME,
} from "@/lib/razorpay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const rateCheck = enforceRateLimit(request, {
      keyPrefix: "order-status",
      limit: 60,
      windowMs: 60 * 1000,
    });
    if (!rateCheck.ok) return rateCheck.response;

    const { searchParams } = new URL(request.url);
    const orderId = String(searchParams.get("orderId") || "").trim();

    if (!orderId) {
      return NextResponse.json(
        { ok: false, error: "Order identifier is required." },
        { status: 400 }
      );
    }

    const cookieValue = request.cookies?.get?.(RECEIPT_COOKIE_NAME)?.value || "";
    if (!hasValidReceiptCookieAccess(cookieValue, orderId)) {
      return NextResponse.json(
        { ok: false, error: "Unauthorized order lookup." },
        { status: 401 }
      );
    }

    const order = await getVerifiedOrder(orderId);
    if (!order) {
      return NextResponse.json(
        { ok: false, error: "Verified order not found." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, order }, { status: 200 });
  } catch (error) {
    return handleRazorpayRouteError(
      "order-status",
      error,
      "Unable to retrieve verified order status."
    );
  }
}
