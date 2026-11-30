import { DEFAULT_CATEGORIES, DEFAULT_PRODUCTS } from "@/lib/catalog";

export const STORAGE_KEYS = {
  PRODUCTS: "kanso_store_products_v1",
  CATEGORIES: "kanso_store_categories_v1",
  CART: "kanso_store_cart_v1",
  WISHLIST: "kanso_store_wishlist_v1",
  PREFERENCES: "kanso_store_preferences_v1",
  ORDERS: "kanso_store_orders_v1",
};

export const DEFAULT_PREFERENCES = {
  saveCheckoutDetails: true,
  preferredSort: "CREATED_AT",
  orderUpdatesOptIn: true,
  customer: {
    fullName: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
  },
};

export function isBrowser() {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined"
  );
}

/**
 * Safely read and parse JSON from browser LocalStorage.
 * Never throws during SSR or when LocalStorage is unavailable/corrupted.
 */
export function readStorage(key, fallback) {
  if (!isBrowser()) {
    return { ok: false, value: fallback, error: null };
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return { ok: true, value: fallback, error: null, missing: true };
    }
    const parsed = JSON.parse(raw);
    return { ok: true, value: parsed, error: null, missing: false };
  } catch (error) {
    return {
      ok: false,
      value: fallback,
      error: error?.message || "Failed to read from localStorage.",
    };
  }
}

/**
 * Safely serialize and write a value to browser LocalStorage.
 */
export function writeStorage(key, value) {
  if (!isBrowser()) {
    return { ok: false, error: "LocalStorage is unavailable on the server." };
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return { ok: true, error: null };
  } catch (error) {
    return {
      ok: false,
      error: error?.message || "Failed to persist data to localStorage.",
    };
  }
}

export function removeStorage(key) {
  if (!isBrowser()) return { ok: false };
  try {
    window.localStorage.removeItem(key);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * Seed product catalog and categories into LocalStorage if missing or invalid.
 */
export function initializeCatalogStorage() {
  if (!isBrowser()) {
    return {
      products: DEFAULT_PRODUCTS,
      categories: DEFAULT_CATEGORIES,
    };
  }

  const storedProducts = readStorage(STORAGE_KEYS.PRODUCTS, null);
  let products = DEFAULT_PRODUCTS;
  if (
    storedProducts.ok &&
    Array.isArray(storedProducts.value) &&
    storedProducts.value.length > 0
  ) {
    products = storedProducts.value;
  } else {
    writeStorage(STORAGE_KEYS.PRODUCTS, DEFAULT_PRODUCTS);
  }

  const storedCategories = readStorage(STORAGE_KEYS.CATEGORIES, null);
  let categories = DEFAULT_CATEGORIES;
  if (
    storedCategories.ok &&
    Array.isArray(storedCategories.value) &&
    storedCategories.value.length > 0
  ) {
    categories = storedCategories.value;
  } else {
    writeStorage(STORAGE_KEYS.CATEGORIES, DEFAULT_CATEGORIES);
  }

  return { products, categories };
}

export function getStoredCartItems() {
  const result = readStorage(STORAGE_KEYS.CART, []);
  if (!result.ok || !Array.isArray(result.value)) {
    return [];
  }
  return result.value
    .filter(
      (item) =>
        item &&
        typeof item.variantId === "string" &&
        Number.isInteger(Number(item.quantity)) &&
        Number(item.quantity) > 0
    )
    .map((item) => ({
      productId: item.productId || "",
      variantId: item.variantId,
      quantity: Math.min(99, Math.max(1, Number(item.quantity))),
    }));
}

export function saveStoredCartItems(items) {
  const sanitized = Array.isArray(items)
    ? items.map((item) => ({
        productId: item.productId || "",
        variantId: item.variantId,
        quantity: Math.min(99, Math.max(1, Number(item.quantity) || 1)),
      }))
    : [];
  return writeStorage(STORAGE_KEYS.CART, sanitized);
}

export function clearStoredCartItems() {
  return writeStorage(STORAGE_KEYS.CART, []);
}

export function getStoredWishlist() {
  const result = readStorage(STORAGE_KEYS.WISHLIST, []);
  if (!result.ok || !Array.isArray(result.value)) {
    return [];
  }
  return Array.from(
    new Set(result.value.filter((id) => typeof id === "string" && id.trim()))
  );
}

export function saveStoredWishlist(productIds) {
  const sanitized = Array.isArray(productIds)
    ? Array.from(
        new Set(productIds.filter((id) => typeof id === "string" && id.trim()))
      )
    : [];
  return writeStorage(STORAGE_KEYS.WISHLIST, sanitized);
}

export function getStoredPreferences() {
  const result = readStorage(STORAGE_KEYS.PREFERENCES, DEFAULT_PREFERENCES);
  if (!result.ok || !result.value || typeof result.value !== "object") {
    return DEFAULT_PREFERENCES;
  }
  return {
    ...DEFAULT_PREFERENCES,
    ...result.value,
    customer: {
      ...DEFAULT_PREFERENCES.customer,
      ...(result.value.customer && typeof result.value.customer === "object"
        ? result.value.customer
        : {}),
    },
  };
}

export function saveStoredPreferences(preferences) {
  const current = getStoredPreferences();
  const next = {
    ...current,
    ...preferences,
    customer: {
      ...current.customer,
      ...(preferences?.customer || {}),
    },
  };
  writeStorage(STORAGE_KEYS.PREFERENCES, next);
  return next;
}

export function getStoredOrders() {
  const result = readStorage(STORAGE_KEYS.ORDERS, []);
  if (!result.ok || !Array.isArray(result.value)) {
    return [];
  }
  return result.value.filter(
    (order) =>
      order &&
      typeof order.id === "string" &&
      typeof order.razorpayOrderId === "string" &&
      typeof order.razorpayPaymentId === "string" &&
      order.status === "paid"
  );
}

/**
 * Persist a server-verified paid order in LocalStorage without duplicates.
 * Never persists any payment secret or signature material.
 */
export function saveVerifiedOrder(order) {
  if (
    !order ||
    order.status !== "paid" ||
    !order.razorpayOrderId ||
    !order.razorpayPaymentId
  ) {
    return { ok: false, orders: getStoredOrders(), duplicate: false };
  }

  const existingOrders = getStoredOrders();
  const isDuplicate = existingOrders.some(
    (existing) =>
      existing.id === order.id ||
      existing.razorpayOrderId === order.razorpayOrderId ||
      existing.razorpayPaymentId === order.razorpayPaymentId
  );

  if (isDuplicate) {
    return { ok: true, orders: existingOrders, duplicate: true };
  }

  const safeOrder = {
    id: order.id,
    orderNumber: order.orderNumber,
    razorpayOrderId: order.razorpayOrderId,
    razorpayPaymentId: order.razorpayPaymentId,
    status: "paid",
    verifiedAt: order.verifiedAt || new Date().toISOString(),
    createdAt: order.createdAt || new Date().toISOString(),
    currencyCode: order.currencyCode || "INR",
    totalQuantity: order.totalQuantity,
    subtotalAmount: order.subtotalAmount,
    shippingAmount: order.shippingAmount,
    totalAmount: order.totalAmount,
    items: Array.isArray(order.items) ? order.items : [],
    customer: order.customer || {},
  };

  const nextOrders = [safeOrder, ...existingOrders];
  const writeResult = writeStorage(STORAGE_KEYS.ORDERS, nextOrders);
  return {
    ok: writeResult.ok,
    orders: nextOrders,
    duplicate: false,
    error: writeResult.error,
  };
}

export function getStoredOrderById(orderId) {
  if (!orderId) return null;
  const orders = getStoredOrders();
  return (
    orders.find(
      (order) =>
        order.id === orderId ||
        order.razorpayOrderId === orderId ||
        order.orderNumber === orderId
    ) || null
  );
}
