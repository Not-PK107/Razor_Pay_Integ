export const STORAGE_KEYS = {
  PRODUCTS: "shop_store_products_v1",
  CATEGORIES: "shop_store_categories_v1",
  CART: "shop_store_cart_v1",
  WISHLIST: "shop_store_wishlist_v1",
  PREFERENCES: "shop_store_preferences_v1",
  ORDERS: "shop_store_orders_v1",
};

export const DEFAULT_PREFERENCES = {
  preferredSort: "CREATED_AT",
};

export function isBrowser() {
  return (
    typeof window !== "undefined" &&
    typeof window.localStorage !== "undefined"
  );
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
