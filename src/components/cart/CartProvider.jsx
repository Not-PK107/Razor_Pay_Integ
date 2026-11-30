"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  STORE_CURRENCY,
  findVariantById,
} from "@/lib/catalog";
import { calculateAuthoritativeCart, MAX_ITEM_QUANTITY } from "@/lib/pricing";
import {
  DEFAULT_PREFERENCES,
  STORAGE_KEYS,
  removeStorage,
} from "@/lib/storage";

const CartContext = createContext(null);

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
  for (const item of cartItems) {
    const match = findVariantById(item.variantId, products);
    if (!match) continue;
    const { product, variant } = match;
    const unitPrice = Number(variant.price.amount);
    const lineTotal = unitPrice * item.quantity;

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

  const summary = calculateAuthoritativeCart(
    lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })),
    products
  );

  const subtotal = summary.ok
    ? summary.subtotalAmount
    : lines.reduce((sum, l) => sum + Number(l.cost.totalAmount.amount), 0);
  const shipping = summary.ok ? summary.shippingAmount : 0;
  const total = summary.ok ? summary.totalAmount : subtotal;
  const totalQuantity = lines.reduce((sum, l) => sum + l.quantity, 0);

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
  const [products] = useState(DEFAULT_PRODUCTS);
  const [categories] = useState(DEFAULT_CATEGORIES);
  const [cartItems, setCartItems] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [orders, setOrders] = useState([]);
  const isHydrated = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    for (const key of Object.values(STORAGE_KEYS)) {
      removeStorage(key);
    }
  }, []);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const clearError = useCallback(() => setError(null), []);

  const addItem = useCallback(
    (variantId, quantity = 1) => {
      setError(null);
      const match = findVariantById(variantId, products);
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

      const safeAddQty = Math.max(
        1,
        Math.min(MAX_ITEM_QUANTITY, Number(quantity) || 1)
      );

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
    },
    [products]
  );

  const updateQuantity = useCallback((variantId, quantity) => {
    setError(null);
    const nextQty = Number(quantity);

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

  const clearCart = useCallback(() => {
    setError(null);
    setCartItems([]);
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
      customer: {
        ...prev.customer,
        ...(partialPreferences?.customer || {}),
      },
    }));
  }, []);

  const recordVerifiedOrder = useCallback((verifiedOrder) => {
    if (
      !verifiedOrder ||
      verifiedOrder.status !== "paid" ||
      !verifiedOrder.razorpayOrderId ||
      !verifiedOrder.razorpayPaymentId
    ) {
      return { ok: false, orders: [], duplicate: false };
    }

    setOrders((prev) => {
      const exists = prev.some(
        (existing) =>
          existing.id === verifiedOrder.id ||
          existing.razorpayOrderId === verifiedOrder.razorpayOrderId ||
          existing.razorpayPaymentId === verifiedOrder.razorpayPaymentId
      );
      return exists ? prev : [verifiedOrder, ...prev];
    });
    setCartItems([]);
    return { ok: true, duplicate: false };
  }, []);

  const cart = useMemo(
    () => buildHydratedCart(cartItems, products),
    [cartItems, products]
  );

  const totalQuantity = cart.totalQuantity;
  const wishlistCount = wishlist.length;

  return (
    <CartContext.Provider
      value={{
        isHydrated,
        products,
        categories,
        cart,
        cartItems,
        totalQuantity,
        isOpen,
        setIsOpen,
        openCart,
        closeCart,
        isPending: false,
        pendingLineId: null,
        error,
        clearError,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        wishlist,
        wishlistCount,
        toggleWishlist,
        isWishlisted,
        preferences,
        updatePreferences,
        orders,
        recordVerifiedOrder,
      }}
    >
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

export const useStore = useCart;
