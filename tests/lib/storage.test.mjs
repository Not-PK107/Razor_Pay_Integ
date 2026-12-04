import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PREFERENCES,
  STORAGE_KEYS,
  isBrowser,
  removeStorage,
} from "../../src/lib/storage.js";

test("storage constants have expected defaults and unique key names", () => {
  assert.equal(DEFAULT_PREFERENCES.preferredSort, "CREATED_AT");
  const values = Object.values(STORAGE_KEYS);
  assert.equal(new Set(values).size, values.length);
  assert.ok(values.length >= 6);
});

test("isBrowser and removeStorage return false safely in Node environment", () => {
  const originalWindow = globalThis.window;
  try {
    delete globalThis.window;
    assert.equal(isBrowser(), false);
    assert.deepEqual(removeStorage(STORAGE_KEYS.CART), { ok: false });

    globalThis.window = {};
    assert.equal(isBrowser(), false);
    assert.deepEqual(removeStorage(STORAGE_KEYS.CART), { ok: false });
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  }
});

test("isBrowser and removeStorage interact properly with mocked localStorage", () => {
  const originalWindow = globalThis.window;
  const removedKeys = [];
  try {
    globalThis.window = {
      localStorage: {
        removeItem(key) {
          removedKeys.push(key);
        },
      },
    };
    assert.equal(isBrowser(), true);
    assert.deepEqual(removeStorage(STORAGE_KEYS.CART), { ok: true });
    assert.deepEqual(removedKeys, [STORAGE_KEYS.CART]);

    globalThis.window = {
      localStorage: {
        removeItem() {
          throw new Error("SecurityError");
        },
      },
    };
    assert.deepEqual(removeStorage(STORAGE_KEYS.CART), { ok: false });
  } finally {
    if (originalWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  }
});
