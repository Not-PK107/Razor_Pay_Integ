"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Loader2,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import {
  useCartActions,
  useCartState,
} from "@/components/cart/CartProvider";
import { SHOP_INFO } from "@/lib/catalog";
import { formatMoney } from "@/lib/format";
import {
  FREE_SHIPPING_THRESHOLD,
  calculateAuthoritativeCart,
} from "@/lib/pricing";
import {
  STORAGE_KEYS,
  readStorage,
  removeStorage,
  writeStorage,
} from "@/lib/storage";
import { validateCustomerPayload } from "@/lib/validation";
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
let razorpayScriptPromise = null;

const TRANSIENT_GATEWAY_STATUSES = new Set([502, 503, 504]);
const PAYMENT_RETRY_DELAYS_MS = [800, 1600];
const PAYMENT_API_TIMEOUT_MS = 15000;
const PENDING_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

function waitMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function postPaymentJson(path, payload) {
  for (let attempt = 0; attempt <= PAYMENT_RETRY_DELAYS_MS.length; attempt += 1) {
    let response;
    try {
      response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal:
          typeof AbortSignal !== "undefined" &&
          typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(PAYMENT_API_TIMEOUT_MS)
            : undefined,
      });
    } catch (fetchError) {
      if (attempt < PAYMENT_RETRY_DELAYS_MS.length) {
        await waitMs(PAYMENT_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new Error(
        fetchError?.name === "TimeoutError"
          ? `Payment request (${path}) timed out. Please try again.`
          : `Unable to reach payment API (${path}). Please check your connection and try again.`
      );
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      if (
        TRANSIENT_GATEWAY_STATUSES.has(response.status) &&
        attempt < PAYMENT_RETRY_DELAYS_MS.length
      ) {
        await waitMs(PAYMENT_RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new Error(
        `Payment endpoint (${path}) returned HTTP ${response.status} instead of JSON.`
      );
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error(
        `Payment endpoint (${path}) returned invalid JSON (HTTP ${response.status}).`
      );
    }
    return { response, data };
  }
}

function loadRazorpayScript() {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise((resolve) => {
    const staleScript = document.querySelector(
      `script[src="${RAZORPAY_SCRIPT_URL}"]`
    );
    if (staleScript) {
      staleScript.remove();
    }

    const script = document.createElement("script");
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;

    const cleanup = (loaded) => {
      if (!loaded) {
        razorpayScriptPromise = null;
        script.remove();
      }
      resolve(loaded);
    };

    script.onload = () => cleanup(Boolean(window.Razorpay));
    script.onerror = () => cleanup(false);
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { isHydrated, cart, cartItems } = useCartState();
  const { recordVerifiedOrder } = useCartActions();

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
  const [pendingVerification, setPendingVerification] = useState(null);

  const paymentLockRef = useRef(false);
  const paymentCapturedRef = useRef(false);

  useEffect(() => {
    if (!isHydrated) return;
    const saved = readStorage(STORAGE_KEYS.PENDING_VERIFICATION, null);
    if (
      saved &&
      typeof saved === "object" &&
      saved.razorpay_order_id &&
      saved.razorpay_payment_id &&
      saved.razorpay_signature &&
      saved.orderToken &&
      Array.isArray(saved.items) &&
      saved.customer
    ) {
      const isExpired =
        typeof saved.savedAt === "number" &&
        Date.now() - saved.savedAt > PENDING_VERIFICATION_TTL_MS;
      if (isExpired) {
        removeStorage(STORAGE_KEYS.PENDING_VERIFICATION);
        setError(
          "An older unverified payment session expired after 24 hours and was cleared."
        );
        return;
      }
      setPendingVerification(saved);
      setForm((prev) => ({ ...prev, ...saved.customer }));
      setError(
        "A previous payment was received by Razorpay and still needs server verification. Click Retry Verification below so you are not charged again."
      );
    }
  }, [isHydrated]);

  function savePendingVerification(payload) {
    const record = { ...payload, savedAt: Date.now() };
    setPendingVerification(record);
    writeStorage(STORAGE_KEYS.PENDING_VERIFICATION, record);
  }

  function clearPendingVerification() {
    setPendingVerification(null);
    removeStorage(STORAGE_KEYS.PENDING_VERIFICATION);
  }

  async function verifyCapturedPayment(verificationPayload) {
    paymentLockRef.current = true;
    setIsSubmitting(true);
    setError(null);
    setStatusMessage("Verifying payment signature with server...");

    try {
      const { savedAt: _savedAt, ...apiPayload } = verificationPayload;
      const { response: verifyResponse, data: verifyData } =
        await postPaymentJson("/api/razorpay/verify-payment", apiPayload);

      const resolvedOrder =
        verifyData?.order && (verifyResponse.ok || verifyData?.duplicate)
          ? verifyData.order
          : null;

      if (!resolvedOrder) {
        throw new Error(
          verifyData?.error ||
            "Payment verification failed. Please retry verification before placing a new order."
        );
      }

      clearPendingVerification();
      recordVerifiedOrder(resolvedOrder);
      router.push(
        `/order-success?orderId=${encodeURIComponent(resolvedOrder.id)}`
      );
    } catch (verifyError) {
      paymentLockRef.current = false;
      setIsSubmitting(false);
      setStatusMessage(null);
      setError(
        verifyError?.message ||
          "Payment could not be verified. Please retry verification using your saved payment reference."
      );
    }
  }

  const cartLines = cart?.lines ?? [];
  const pendingSummary =
    pendingVerification?.items?.length
      ? calculateAuthoritativeCart(pendingVerification.items)
      : null;
  const usePendingSummary = Boolean(pendingVerification && pendingSummary?.ok);

  const lines = usePendingSummary
    ? pendingSummary.items.map((item) => ({
        id: item.id,
        quantity: item.quantity,
        cost: {
          totalAmount: {
            amount: String(item.lineTotal),
            currencyCode: item.currencyCode,
          },
        },
        merchandise: {
          title: item.variantTitle,
          image: item.image,
          product: { title: item.title },
        },
      }))
    : cartLines;

  const subtotal = usePendingSummary
    ? {
        amount: String(pendingSummary.subtotalAmount),
        currencyCode: pendingSummary.currencyCode,
      }
    : cart?.cost?.subtotalAmount;

  const shipping = usePendingSummary
    ? {
        amount: String(pendingSummary.shippingAmount),
        currencyCode: pendingSummary.currencyCode,
      }
    : cart?.cost?.shippingAmount;

  const total = usePendingSummary
    ? {
        amount: String(pendingSummary.totalAmount),
        currencyCode: pendingSummary.currencyCode,
      }
    : cart?.cost?.totalAmount;

  const subtotalNumeric = Number(subtotal?.amount || 0);
  const fieldsDisabled = isSubmitting || Boolean(pendingVerification);

  function handleFieldChange(field, value) {
    setForm((prev) => ({ ...prev, [field]: value }));
  }

  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    if (paymentLockRef.current || isSubmitting) return;

    if (pendingVerification) {
      await verifyCapturedPayment(pendingVerification);
      return;
    }

    setError(null);
    setStatusMessage(null);

    if (!cartItems.length) {
      setError("Your shopping bag is empty.");
      return;
    }

    const validation = validateCustomerPayload(form);
    if (!validation.ok) {
      setError(validation.error);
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
        variantId: item.variantId,
        quantity: item.quantity,
      }));
      const customerSnapshot = validation.customer;

      const { response: createResponse, data: createData } =
        await postPaymentJson("/api/razorpay/create-order", {
          items: itemsPayload,
          customer: customerSnapshot,
        });

      if (!createResponse.ok || !createData.ok) {
        throw new Error(
          createData.error || "Unable to create Razorpay order."
        );
      }

      setStatusMessage("Opening Razorpay payment window...");
      let lastFailureMessage = null;
      paymentCapturedRef.current = false;

      const rzp = new window.Razorpay({
        key: createData.keyId,
        amount: createData.amount,
        currency: createData.currency,
        name: SHOP_INFO.name,
        description: `Order for ${createData.summary?.totalQuantity || lines.length} item(s)`,
        order_id: createData.razorpayOrderId,
        prefill: {
          name: customerSnapshot.fullName,
          email: customerSnapshot.email,
          contact: customerSnapshot.phone,
        },
        notes: {
          shippingCity: customerSnapshot.city,
          shippingPostalCode: customerSnapshot.postalCode,
        },
        theme: {
          color: "#1c1917",
        },
        modal: {
          ondismiss: () => {
            if (paymentCapturedRef.current) return;
            paymentLockRef.current = false;
            setIsSubmitting(false);
            setStatusMessage(null);
            setError(
              lastFailureMessage ||
                "Payment window was closed before completion. Your bag has been preserved."
            );
          },
        },
        handler: async (razorpayResponse) => {
          paymentCapturedRef.current = true;
          lastFailureMessage = null;
          const verificationPayload = {
            razorpay_order_id: razorpayResponse?.razorpay_order_id,
            razorpay_payment_id: razorpayResponse?.razorpay_payment_id,
            razorpay_signature: razorpayResponse?.razorpay_signature,
            orderToken: createData.orderToken,
            items: itemsPayload,
            customer: customerSnapshot,
          };
          savePendingVerification(verificationPayload);
          await verifyCapturedPayment(verificationPayload);
        },
      });

      rzp.on("payment.failed", (failureEvent) => {
        const failureReason =
          failureEvent?.error?.description ||
          failureEvent?.error?.reason ||
          "Payment failed at the gateway.";
        lastFailureMessage = `${failureReason} Please try again.`;
        setError(lastFailureMessage);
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
      ) : lines.length === 0 && !pendingVerification ? (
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
            {pendingVerification && (
              <Alert>
                <AlertCircle />
                <AlertTitle>Pending Payment Verification</AlertTitle>
                <AlertDescription className="space-y-3">
                  <p>
                    Payment{" "}
                    <span className="font-mono text-xs text-foreground">
                      {pendingVerification.razorpay_payment_id}
                    </span>{" "}
                    for order{" "}
                    <span className="font-mono text-xs text-foreground">
                      {pendingVerification.razorpay_order_id}
                    </span>{" "}
                    is waiting for server confirmation. Retry verification below
                    without paying again.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={fieldsDisabled}
                      onClick={() => verifyCapturedPayment(pendingVerification)}
                      className="gap-1.5"
                    >
                      <RefreshCw className="size-3.5" />
                      Retry Verification
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={fieldsDisabled}
                      onClick={() => {
                        clearPendingVerification();
                        setError(null);
                      }}
                    >
                      Discard &amp; Start Over
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                    disabled={fieldsDisabled}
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
                  ) : pendingVerification ? (
                    <>
                      <RefreshCw className="size-4" />
                      Retry Payment Verification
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
