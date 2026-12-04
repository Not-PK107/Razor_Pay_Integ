"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";
import { useCart } from "@/components/cart/CartProvider";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/format";

function OrderSuccessContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get("orderId") || "";
  const { isHydrated, orders, recordVerifiedOrder } = useCart();
  const [serverOrder, setServerOrder] = useState(null);
  const [isFetchingServerOrder, setIsFetchingServerOrder] = useState(false);

  const localOrder = orderId
    ? orders.find(
        (entry) =>
          entry.id === orderId ||
          entry.razorpayOrderId === orderId ||
          entry.orderNumber === orderId
      )
    : null;

  useEffect(() => {
    if (!isHydrated || !orderId || localOrder) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsFetchingServerOrder(true);

    fetch(`/api/razorpay/order-status?orderId=${encodeURIComponent(orderId)}`, {
      credentials: "same-origin",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.order) {
          setServerOrder(data.order);
          recordVerifiedOrder(data.order, { clearCart: false });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setIsFetchingServerOrder(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isHydrated, orderId, localOrder, recordVerifiedOrder]);

  const order = localOrder || serverOrder;

  if (!isHydrated || (isFetchingServerOrder && !order)) {
    return (
      <div className="storefront-container storefront-section max-w-3xl space-y-6">
        <Skeleton className="h-28 w-full rounded-4xl" />
        <Skeleton className="h-72 w-full rounded-4xl" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="storefront-container storefront-section max-w-2xl">
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageCheck />
            </EmptyMedia>
            <EmptyTitle>Verified order not found</EmptyTitle>
            <EmptyDescription>
              We couldn&apos;t locate this order in your current session.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row gap-3">
            <Link href="/products" className={buttonVariants()}>
              Continue Shopping
              <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/"
              className={buttonVariants({ variant: "outline" })}
            >
              Return Home
            </Link>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  const currency = order.currencyCode || "INR";

  return (
    <div className="storefront-container storefront-section max-w-3xl space-y-8">
      <Card className="storefront-surface-hero shadow-(--storefront-shadow-card)">
        <CardContent className="flex flex-col gap-4 py-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <CheckCircle2 className="size-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="storefront-kicker">Order Confirmed</p>
                <Badge>Paid &amp; Verified</Badge>
              </div>
              <h1 className="storefront-heading text-2xl font-semibold sm:text-3xl">
                Thank you, {order.customer?.fullName || "Customer"}
              </h1>
              <p className="text-sm text-muted-foreground">
                Order <span className="font-medium text-foreground">{order.orderNumber}</span>{" "}
                has been verified via Razorpay.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-(--storefront-shadow-card)">
        <CardHeader className="border-b">
          <CardTitle>Order &amp; Payment Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 pt-2">
          <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div className="space-y-1">
              <p className="storefront-kicker">Razorpay Payment ID</p>
              <p className="font-mono text-xs break-all text-foreground">
                {order.razorpayPaymentId}
              </p>
            </div>
            <div className="space-y-1">
              <p className="storefront-kicker">Razorpay Order ID</p>
              <p className="font-mono text-xs break-all text-foreground">
                {order.razorpayOrderId}
              </p>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <p className="storefront-kicker">Shipping Address</p>
              <p className="text-muted-foreground">
                {order.customer?.fullName} &bull; {order.customer?.phone} &bull;{" "}
                {order.customer?.email}
              </p>
              <p className="text-muted-foreground">
                {[
                  order.customer?.addressLine1,
                  order.customer?.addressLine2,
                  order.customer?.city,
                  order.customer?.state,
                  order.customer?.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
          </div>

          <Separator />

          <ul className="divide-y divide-border">
            {order.items?.map((item) => (
              <li
                key={item.variantId}
                className="flex items-center gap-4 py-3 first:pt-0 last:pb-0"
              >
                <div className="relative size-14 shrink-0 overflow-hidden rounded-(--storefront-radius-control) border border-border bg-(--storefront-surface-media)">
                  {item.image?.url && (
                    <Image
                      src={item.image.url}
                      alt={item.image.altText || item.title}
                      fill
                      sizes="56px"
                      className="object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${item.handle}`}
                    className="line-clamp-1 text-sm font-medium hover:underline"
                  >
                    {item.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {item.variantTitle} &times; {item.quantity}
                  </p>
                </div>
                <span className="text-sm font-medium tabular-nums">
                  {formatMoney({
                    amount: item.lineTotal,
                    currencyCode: currency,
                  })}
                </span>
              </li>
            ))}
          </ul>

          <Separator />

          <div className="space-y-2 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">
                {formatMoney({
                  amount: order.subtotalAmount,
                  currencyCode: currency,
                })}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Shipping</span>
              <span className="tabular-nums">
                {Number(order.shippingAmount) === 0
                  ? "Free"
                  : formatMoney({
                      amount: order.shippingAmount,
                      currencyCode: currency,
                    })}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 text-base font-semibold">
              <span>Total Paid</span>
              <span className="tabular-nums">
                {formatMoney({
                  amount: order.totalAmount,
                  currencyCode: currency,
                })}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-4 text-foreground" />
              <span>Signature verified on server</span>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href="/"
                className={buttonVariants({ variant: "outline" })}
              >
                Return Home
              </Link>
              <Link href="/products" className={buttonVariants()}>
                Continue Shopping
                <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function OrderSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="storefront-container storefront-section max-w-3xl space-y-6">
          <Skeleton className="h-28 w-full rounded-4xl" />
          <Skeleton className="h-72 w-full rounded-4xl" />
        </div>
      }
    >
      <OrderSuccessContent />
    </Suspense>
  );
}
