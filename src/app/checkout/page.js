"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Loader2,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { useStore } from "@/components/cart/CartProvider";
import { SHOP_INFO } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";
import { FREE_SHIPPING_THRESHOLD } from "@/lib/pricing";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

const RAZORPAY_SCRIPT_URL = "https://checkout.razorpay.com/v1/checkout.js";
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

function buildApiUrl(path) {
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

async function postPaymentJson(path, payload) {
  const url = buildApiUrl(path);
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      `Unable to reach payment API (${path}). Ensure your hosting environment runs Next.js server API routes (e.g., Node.js / AppSail / Vercel) or set NEXT_PUBLIC_API_BASE_URL to your backend API URL.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error(
      `Payment endpoint (${path}) returned HTTP ${response.status} instead of JSON. Ensure Next.js API routes are active on your deployment.`
    );
  }

  const data = await response.json();
  return { response, data };
}

function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    const existing = document.querySelector(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function validateForm(form) {
  if (!form.fullName || form.fullName.trim().length < 2) {
    return "Please enter your full name.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    return "Please enter a valid email address.";
  }
  const phoneDigits = form.phone.replace(/\D/g, "");
  if (phoneDigits.length < 10 || phoneDigits.length > 15) {
    return "Please enter a valid 10-digit phone number.";
  }
  if (!form.addressLine1 || form.addressLine1.trim().length < 5) {
    return "Please enter your street address.";
  }
  if (!form.city || form.city.trim().length < 2) {
    return "Please enter your city.";
  }
  if (!form.state || form.state.trim().length < 2) {
    return "Please enter your state.";
  }
  if (!/^[A-Za-z0-9\s-]{4,10}$/.test(form.postalCode.trim())) {
    return "Please enter a valid postal / PIN code.";
  }
  return null;
}

export default function CheckoutPage() {
  const router = useRouter();
  const {
    isHydrated,
    cart,
    cartItems,
    recordVerifiedOrder,
  } = useStore();

  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    notes: "",
  });
  const [statusMessage, setStatusMessage] = useState(null);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const paymentLockRef = useRef(false);

  const lines = cart?.lines ?? [];
  const subtotal = cart?.cost?.subtotalAmount;
  const shipping = cart?.cost?.shippingAmount;
  const total = cart?.cost?.totalAmount;
  const subtotalNumeric = Number(subtotal?.amount || 0);

  function handleFieldChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    if (paymentLockRef.current || isSubmitting) return;

    setError(null);
    setStatusMessage(null);

    if (!cartItems.length) {
      setError("Your shopping bag is empty.");
      return;
    }

    const validationError = validateForm(form);
    if (validationError) {
      setError(validationError);
      return;
    }

    paymentLockRef.current = true;
    setIsSubmitting(true);
    setStatusMessage("Preparing secure Razorpay order...");

    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        throw new Error(
          "Could not load Razorpay Checkout SDK. Please check your connection and try again."
        );
      }

      const itemsPayload = cartItems.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        quantity: item.quantity,
      }));

      const { response: createResponse, data: createData } =
        await postPaymentJson("/api/razorpay/create-order", {
          items: itemsPayload,
          customer: form,
        });

      if (!createResponse.ok || !createData.ok) {
        throw new Error(
          createData.error || "Unable to create Razorpay order."
        );
      }

      setStatusMessage("Opening Razorpay payment window...");

      const rzp = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amount,
        currency: createData.currency,
        name: SHOP_INFO.name,
        description: `Order for ${createData.summary?.totalQuantity || lines.length} item(s)`,
        order_id: createData.razorpayOrderId,
        prefill: {
          name: form.fullName.trim(),
          email: form.email.trim(),
          contact: form.phone.trim(),
        },
        notes: {
          shippingCity: form.city.trim(),
          shippingPostalCode: form.postalCode.trim(),
        },
        theme: {
          color: "#1c1917",
        },
        modal: {
          ondismiss: () => {
            paymentLockRef.current = false;
            setIsSubmitting(false);
            setStatusMessage(null);
            setError(
              "Payment window was closed before completion. Your bag has been preserved."
            );
          },
        },
        handler: async (razorpayResponse) => {
          setStatusMessage("Verifying payment signature with server...");
          try {
            const { response: verifyResponse, data: verifyData } =
              await postPaymentJson("/api/razorpay/verify-payment", {
                razorpay_order_id: razorpayResponse?.razorpay_order_id,
                razorpay_payment_id: razorpayResponse?.razorpay_payment_id,
                razorpay_signature: razorpayResponse?.razorpay_signature,
                orderToken: createData.orderToken,
                items: itemsPayload,
                customer: form,
              });

            if (!verifyResponse.ok || !verifyData.ok || !verifyData.order) {
              throw new Error(
                verifyData.error ||
                  "Payment verification failed. Please contact support with your payment ID."
              );
            }

            recordVerifiedOrder(verifyData.order);
            router.push(
              `/order-success?orderId=${encodeURIComponent(verifyData.order.id)}`
            );
          } catch (verifyError) {
            paymentLockRef.current = false;
            setIsSubmitting(false);
            setStatusMessage(null);
            setError(
              verifyError?.message ||
                "Payment could not be verified. Your order was not confirmed."
            );
          }
        },
      });

      rzp.on("payment.failed", (failureEvent) => {
        const failureReason =
          failureEvent?.error?.description ||
          failureEvent?.error?.reason ||
          "Payment failed at the gateway.";
        paymentLockRef.current = false;
        setIsSubmitting(false);
        setStatusMessage(null);
        setError(`${failureReason} Please try again.`);
      });

      rzp.open();
    } catch (err) {
      paymentLockRef.current = false;
      setIsSubmitting(false);
      setStatusMessage(null);
      setError(
        err?.message || "Something went wrong while starting checkout."
      );
    }
  }

  return (
    <div className="storefront-container storefront-section">
      <div className="mb-8 flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="storefront-kicker">Secure Checkout</p>
          <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
            Checkout
          </h1>
        </div>
        <Link
          href="/products"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          <ArrowLeft className="size-4" />
          Continue Shopping
        </Link>
      </div>

      {!isHydrated ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <Skeleton className="h-96 w-full rounded-4xl" />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <Skeleton className="h-80 w-full rounded-4xl" />
          </div>
        </div>
      ) : lines.length === 0 ? (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ShoppingBag />
            </EmptyMedia>
            <EmptyTitle>Your bag is empty</EmptyTitle>
            <EmptyDescription>
              Add products to your shopping bag before proceeding to checkout.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/products" className={buttonVariants()}>
              Browse Products
              <ArrowRight className="size-4" />
            </Link>
          </EmptyContent>
        </Empty>
      ) : (
        <form
          onSubmit={handleCheckoutSubmit}
          className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start"
        >
          <div className="space-y-6 lg:col-span-7">
            {error && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Checkout Notice</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Card className="shadow-(--storefront-shadow-card)">
              <CardHeader className="border-b">
                <CardTitle>Contact &amp; Shipping Details</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="checkout-fullName"
                    className="text-xs font-medium text-foreground"
                  >
                    Full Name *
                  </label>
                  <Input
                    id="checkout-fullName"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={form.fullName}
                    onChange={(e) =>
                      handleFieldChange("fullName", e.target.value)
                    }
                    placeholder="Aarav Sharma"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-email"
                    className="text-xs font-medium text-foreground"
                  >
                    Email Address *
                  </label>
                  <Input
                    id="checkout-email"
                    type="email"
                    required
                    disabled={isSubmitting}
                    value={form.email}
                    onChange={(e) => handleFieldChange("email", e.target.value)}
                    placeholder="aarav@example.com"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-phone"
                    className="text-xs font-medium text-foreground"
                  >
                    Phone Number *
                  </label>
                  <Input
                    id="checkout-phone"
                    type="tel"
                    required
                    disabled={isSubmitting}
                    value={form.phone}
                    onChange={(e) => handleFieldChange("phone", e.target.value)}
                    placeholder="9876543210"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="checkout-address1"
                    className="text-xs font-medium text-foreground"
                  >
                    Address Line 1 *
                  </label>
                  <Input
                    id="checkout-address1"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={form.addressLine1}
                    onChange={(e) =>
                      handleFieldChange("addressLine1", e.target.value)
                    }
                    placeholder="42 Indiranagar 100 Feet Road"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label
                    htmlFor="checkout-address2"
                    className="text-xs font-medium text-foreground"
                  >
                    Apartment, Landmark (Optional)
                  </label>
                  <Input
                    id="checkout-address2"
                    type="text"
                    disabled={isSubmitting}
                    value={form.addressLine2}
                    onChange={(e) =>
                      handleFieldChange("addressLine2", e.target.value)
                    }
                    placeholder="Floor 3, Near Metro Station"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-city"
                    className="text-xs font-medium text-foreground"
                  >
                    City *
                  </label>
                  <Input
                    id="checkout-city"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={form.city}
                    onChange={(e) => handleFieldChange("city", e.target.value)}
                    placeholder="Bengaluru"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-state"
                    className="text-xs font-medium text-foreground"
                  >
                    State *
                  </label>
                  <Input
                    id="checkout-state"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={form.state}
                    onChange={(e) => handleFieldChange("state", e.target.value)}
                    placeholder="Karnataka"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-postalCode"
                    className="text-xs font-medium text-foreground"
                  >
                    PIN / Postal Code *
                  </label>
                  <Input
                    id="checkout-postalCode"
                    type="text"
                    required
                    disabled={isSubmitting}
                    value={form.postalCode}
                    onChange={(e) =>
                      handleFieldChange("postalCode", e.target.value)
                    }
                    placeholder="560038"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="checkout-notes"
                    className="text-xs font-medium text-foreground"
                  >
                    Delivery Note (Optional)
                  </label>
                  <Input
                    id="checkout-notes"
                    type="text"
                    disabled={isSubmitting}
                    value={form.notes}
                    onChange={(e) => handleFieldChange("notes", e.target.value)}
                    placeholder="Call on arrival"
                  />
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-5">
            <Card className="sticky top-24 shadow-(--storefront-shadow-card)">
              <CardHeader className="border-b">
                <CardTitle>Order Summary</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5 pt-2">
                <ul className="divide-y divide-border">
                  {lines.map((line) => {
                    const merchandise = line.merchandise;
                    const product = merchandise?.product;
                    const image = merchandise?.image;
                    return (
                      <li
                        key={line.id}
                        className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="relative size-14 shrink-0 overflow-hidden rounded-(--storefront-radius-control) border border-border bg-(--storefront-surface-media)">
                          {image?.url && (
                            <Image
                              src={image.url}
                              alt={image.altText || product?.title || "Product"}
                              fill
                              sizes="56px"
                              className="object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-1 text-sm font-medium">
                            {product?.title}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {merchandise?.title} &times; {line.quantity}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-medium tabular-nums">
                          {formatMoney(line.cost?.totalAmount)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <Separator />

                <div className="space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Subtotal</span>
                    <span className="font-medium tabular-nums">
                      {formatMoney(subtotal)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Shipping</span>
                    <span className="font-medium tabular-nums">
                      {subtotalNumeric >= FREE_SHIPPING_THRESHOLD
                        ? "Free"
                        : formatMoney(shipping)}
                    </span>
                  </div>
                  <Separator className="my-2" />
                  <div className="flex items-center justify-between text-base font-semibold">
                    <span>Total Payable</span>
                    <span className="tabular-nums">{formatMoney(total)}</span>
                  </div>
                </div>

                {statusMessage && (
                  <p className="text-xs font-medium text-muted-foreground">
                    {statusMessage}
                  </p>
                )}

                <Button
                  type="submit"
                  size="lg"
                  disabled={isSubmitting}
                  className="h-11 w-full gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Processing Payment...
                    </>
                  ) : (
                    <>
                      <Lock className="size-4" />
                      Pay {formatMoney(total)} with Razorpay
                    </>
                  )}
                </Button>

                <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <ShieldCheck className="size-4 shrink-0 text-foreground" />
                  <span>
                    Server-calculated pricing &amp; HMAC SHA256 verified
                    payments
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        </form>
      )}
    </div>
  );
}
