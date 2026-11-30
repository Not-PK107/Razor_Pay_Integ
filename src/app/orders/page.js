"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, PackageCheck, RotateCcw } from "lucide-react";
import { useStore } from "@/components/cart/CartProvider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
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

export default function OrdersPage() {
  const { isHydrated, orders, addItem } = useStore();

  function handleReorder(order) {
    for (const item of order.items || []) {
      if (item.variantId) {
        addItem(item.variantId, item.quantity || 1);
      }
    }
  }

  return (
    <div className="storefront-container storefront-section">
      <div className="mb-8 space-y-2 border-b border-border pb-8">
        <p className="storefront-kicker">Verified Purchases</p>
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Order History
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Server-verified Razorpay orders stored locally in your browser.
        </p>
      </div>

      {!isHydrated ? (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full rounded-4xl" />
          <Skeleton className="h-48 w-full rounded-4xl" />
        </div>
      ) : orders.length > 0 ? (
        <div className="space-y-6">
          {orders.map((order) => {
            const currency = order.currencyCode || "INR";
            const formattedDate = new Date(order.createdAt).toLocaleString(
              "en-IN",
              {
                dateStyle: "medium",
                timeStyle: "short",
              }
            );

            return (
              <Card key={order.id} className="shadow-(--storefront-shadow-card)">
                <CardHeader className="flex flex-col gap-3 border-b sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{order.orderNumber}</CardTitle>
                      <Badge>Paid &amp; Verified</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Placed on {formattedDate} &bull; Payment ID:{" "}
                      <span className="font-mono">
                        {order.razorpayPaymentId}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-base font-semibold tabular-nums">
                      {formatMoney({
                        amount: order.totalAmount,
                        currencyCode: currency,
                      })}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleReorder(order)}
                      className="gap-1.5"
                    >
                      <RotateCcw className="size-3.5" />
                      Reorder
                    </Button>
                    <Link
                      href={`/order-success?orderId=${encodeURIComponent(order.id)}`}
                      className={buttonVariants({
                        variant: "secondary",
                        size: "sm",
                      })}
                    >
                      Receipt
                    </Link>
                  </div>
                </CardHeader>

                <CardContent className="pt-2">
                  <ul className="divide-y divide-border">
                    {order.items?.map((item) => (
                      <li
                        key={`${order.id}-${item.variantId}`}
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
                  {order.customer?.city && (
                    <>
                      <Separator className="my-3" />
                      <p className="text-xs text-muted-foreground">
                        Shipping to {order.customer.fullName},{" "}
                        {order.customer.addressLine1}, {order.customer.city},{" "}
                        {order.customer.state} {order.customer.postalCode}
                      </p>
                    </>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PackageCheck />
            </EmptyMedia>
            <EmptyTitle>No verified orders yet</EmptyTitle>
            <EmptyDescription>
              Completed Razorpay orders will appear here after server
              verification.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/products" className={buttonVariants()}>
              Start Shopping
              <ArrowRight className="size-4" />
            </Link>
          </EmptyContent>
        </Empty>
      )}
    </div>
  );
}
