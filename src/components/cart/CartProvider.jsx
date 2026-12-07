"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  STORE_CURRENCY,
  findVariantById,
} from "@/lib/catalog";
import {
  FREE_SHIPPING_THRESHOLD,
  MAX_ITEM_QUANTITY,
  STANDARD_SHIPPING_FEE,
} from "@/lib/pricing";
import {
  DEFAULT_PREFERENCES,
  STORAGE_KEYS,
  readStorage,
  writeStorage,
} from "@/lib/storage";

const CartContext = createContext(null);

const VALID_SORT_VALUES = new Set([
  "CREATED_AT",
  "BEST_SELLING",
  "PRICE_ASC",
  "PRICE_DESC",
  "TITLE",
]);

function sanitizeStoredCartItems(raw, products) {
  if (!Array.isArray(raw)) return [];
  const next = [];
  const seen = new Set();
  for (const item of raw) {
    const variantId =
      typeof item?.variantId === "string" ? item.variantId.trim() : "";
    if (!variantId || seen.has(variantId)) continue;
    const match = findVariantById(variantId, products);
    if (!match) continue;
    const parsedQty = Number(item?.quantity);
    const safeQty = Number.isFinite(parsedQty)
      ? Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.trunc(parsedQty) || 1))
      : 1;
    seen.add(variantId);
    next.push({
      productId: match.product.id,
      variantId,
      quantity: safeQty,
    });
  }
  return next;
}

function sanitizeStoredWishlist(raw, products) {
  if (!Array.isArray(raw)) return [];
  const validIds = new Set(products.map((p) => p.id));
  const seen = new Set();
  const next = [];
  for (const id of raw) {
    if (typeof id === "string" && validIds.has(id) && !seen.has(id)) {
      seen.add(id);
      next.push(id);
    }
  }
  return next;
}

function sanitizeStoredPreferences(raw) {
  if (!raw || typeof raw !== "object") return DEFAULT_PREFERENCES;
  return {
    preferredSort: VALID_SORT_VALUES.has(raw.preferredSort)
      ? raw.preferredSort
      : DEFAULT_PREFERENCES.preferredSort,
  };
}

function sanitizeStoredOrders(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const next = [];
  for (const order of raw) {
    if (
      order &&
      typeof order === "object" &&
      typeof order.id === "string" &&
      order.status === "paid" &&
      typeof order.razorpayOrderId === "string" &&
      typeof order.razorpayPaymentId === "string" &&
      !seen.has(order.id)
    ) {
      seen.add(order.id);
      next.push(order);
    }
  }
  return next.slice(0, 50);
}

function buildHydratedCart(cartItems, products) {
  if (!cartItems.length) {
    return {
      totalQuantity: 0,
      lines: [],
      cost: {
        subtotalAmount: { amount: "0", currencyCode: STORE_CURRENCY },
        shippingAmount: { amount: "0", currencyCode: STORE_CURRENCY },
        totalAmount: { amount: "0", currencyCode: STORE_CURRENCY },
      },
    };
  }

  const lines = [];
  let subtotal = 0;
  let totalQuantity = 0;

  for (const item of cartItems) {
    const match = findVariantById(item.variantId, products);
    if (!match) continue;
    const { product, variant } = match;
    const unitPrice = Number(variant.price.amount);
    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;
    totalQuantity += item.quantity;

    lines.push({
      id: variant.id,
      productId: product.id,
      variantId: variant.id,
      quantity: item.quantity,
      cost: {
        amountPerQuantity: variant.price,
        totalAmount: {
          amount: String(lineTotal),
          currencyCode: variant.price.currencyCode || STORE_CURRENCY,
        },
      },
      merchandise: {
        id: variant.id,
        title: variant.title,
        availableForSale: Boolean(
          product.availableForSale && variant.availableForSale
        ),
        price: variant.price,
        compareAtPrice: variant.compareAtPrice || null,
        selectedOptions: variant.selectedOptions || [],
        image:
          variant.image || product.featuredImage || product.images?.[0] || null,
        product: {
          id: product.id,
          handle: product.handle,
          title: product.title,
          featuredImage: product.featuredImage || product.images?.[0] || null,
        },
      },
    });
  }

  const shipping =
    subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : STANDARD_SHIPPING_FEE;
  const total = subtotal + shipping;

  return {
    totalQuantity,
    lines,
    cost: {
      subtotalAmount: { amount: String(subtotal), currencyCode: STORE_CURRENCY },
      shippingAmount: { amount: String(shipping), currencyCode: STORE_CURRENCY },
      totalAmount: { amount: String(total), currencyCode: STORE_CURRENCY },
    },
  };
}

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [orders, setOrders] = useState([]);
  const [isHydrated, setIsHydrated] = useState(false);

  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const syncFromStorage = () => {
      setCartItems(
        sanitizeStoredCartItems(
          readStorage(STORAGE_KEYS.CART, []),
          DEFAULT_PRODUCTS
        )
      );
      setWishlist(
        sanitizeStoredWishlist(
          readStorage(STORAGE_KEYS.WISHLIST, []),
          DEFAULT_PRODUCTS
        )
      );
      setPreferences(
        sanitizeStoredPreferences(
          readStorage(STORAGE_KEYS.PREFERENCES, DEFAULT_PREFERENCES)
        )
      );
      setOrders(sanitizeStoredOrders(readStorage(STORAGE_KEYS.ORDERS, [])));
      setIsHydrated(true);
    };

    syncFromStorage();

    const handleStorageEvent = (event) => {
      if (!event.key || Object.values(STORAGE_KEYS).includes(event.key)) {
        syncFromStorage();
      }
    };
    window.addEventListener("storage", handleStorageEvent);
    return () => window.removeEventListener("storage", handleStorageEvent);
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    writeStorage(STORAGE_KEYS.CART, cartItems);
  }, [isHydrated, cartItems]);

  useEffect(() => {
    if (!isHydrated) return;
    writeStorage(STORAGE_KEYS.WISHLIST, wishlist);
  }, [isHydrated, wishlist]);

  useEffect(() => {
    if (!isHydrated) return;
    writeStorage(STORAGE_KEYS.PREFERENCES, preferences);
  }, [isHydrated, preferences]);

  useEffect(() => {
    if (!isHydrated) return;
    writeStorage(STORAGE_KEYS.ORDERS, orders);
  }, [isHydrated, orders]);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const clearError = useCallback(() => setError(null), []);

  const addItem = useCallback((variantId, quantity = 1) => {
    setError(null);
    const match = findVariantById(variantId, DEFAULT_PRODUCTS);
    if (!match) {
      setError("Selected product variant could not be found.");
      setIsOpen(true);
      return;
    }

    const { product, variant } = match;
    if (!product.availableForSale || !variant.availableForSale) {
      setError(`${product.title} (${variant.title}) is currently sold out.`);
      setIsOpen(true);
      return;
    }

    const parsedQty = Number(quantity);
    const safeAddQty = Number.isFinite(parsedQty)
      ? Math.max(1, Math.min(MAX_ITEM_QUANTITY, Math.trunc(parsedQty) || 1))
      : 1;

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.variantId === variantId);
      if (existingIndex >= 0) {
        return prev.map((item, idx) =>
          idx === existingIndex
            ? {
                ...item,
                quantity: Math.min(
                  MAX_ITEM_QUANTITY,
                  item.quantity + safeAddQty
                ),
              }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          variantId,
          quantity: safeAddQty,
        },
      ];
    });
    setIsOpen(true);
  }, []);

  const updateQuantity = useCallback((variantId, quantity) => {
    setError(null);
    const parsedQty = Number(quantity);
    if (!Number.isFinite(parsedQty)) return;
    const nextQty = Math.trunc(parsedQty);

    setCartItems((prev) =>
      nextQty <= 0
        ? prev.filter((item) => item.variantId !== variantId)
        : prev.map((item) =>
            item.variantId === variantId
              ? {
                  ...item,
                  quantity: Math.min(MAX_ITEM_QUANTITY, Math.max(1, nextQty)),
                }
              : item
          )
    );
  }, []);

  const removeItem = useCallback((variantId) => {
    setError(null);
    setCartItems((prev) => prev.filter((item) => item.variantId !== variantId));
  }, []);

  const toggleWishlist = useCallback((productId) => {
    if (!productId) return;
    setWishlist((prev) =>
      prev.includes(productId)
        ? prev.filter((id) => id !== productId)
        : [productId, ...prev]
    );
  }, []);

  const isWishlisted = useCallback(
    (productId) => wishlist.includes(productId),
    [wishlist]
  );

  const updatePreferences = useCallback((partialPreferences) => {
    setPreferences((prev) => ({
      ...prev,
      ...partialPreferences,
    }));
  }, []);

  const recordVerifiedOrder = useCallback(
    (verifiedOrder, { clearCart = true } = {}) => {
      if (
        !verifiedOrder ||
        verifiedOrder.status !== "paid" ||
        !verifiedOrder.razorpayOrderId ||
        !verifiedOrder.razorpayPaymentId
      ) {
        return;
      }

      setOrders((prev) => {
        const exists = prev.some(
          (existing) =>
            existing.id === verifiedOrder.id ||
            existing.razorpayOrderId === verifiedOrder.razorpayOrderId ||
            existing.razorpayPaymentId === verifiedOrder.razorpayPaymentId
        );
        return exists ? prev : [verifiedOrder, ...prev].slice(0, 50);
      });
      if (clearCart) {
        setCartItems([]);
      }
    },
    []
  );

  const cart = useMemo(
    () => buildHydratedCart(cartItems, DEFAULT_PRODUCTS),
    [cartItems]
  );

  const totalQuantity = cart.totalQuantity;
  const wishlistCount = wishlist.length;

  const contextValue = useMemo(
    () => ({
      isHydrated,
      products: DEFAULT_PRODUCTS,
      categories: DEFAULT_CATEGORIES,
      cart,
      cartItems,
      totalQuantity,
      isOpen,
      setIsOpen,
      openCart,
      closeCart,
      error,
      clearError,
      addItem,
      updateQuantity,
      removeItem,
      wishlist,
      wishlistCount,
      toggleWishlist,
      isWishlisted,
      preferences,
      updatePreferences,
      orders,
      recordVerifiedOrder,
    }),
    [
      isHydrated,
      cart,
      cartItems,
      totalQuantity,
      isOpen,
      openCart,
      closeCart,
      error,
      clearError,
      addItem,
      updateQuantity,
      removeItem,
      wishlist,
      wishlistCount,
      toggleWishlist,
      isWishlisted,
      preferences,
      updatePreferences,
      orders,
      recordVerifiedOrder,
    ]
  );

  return (
    <CartContext.Provider value={contextValue}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider.");
  }
  return ctx;
}
