import "server-only";
import { NextResponse } from "next/server";

const RATE_LIMIT_STORE_KEY = "__shopApiRateLimitStore";
const MAX_TRACKED_KEYS = 5000;

function isRunningUnderNodeTest() {
  return (
    process.execArgv.includes("--test") ||
    process.argv.includes("--test") ||
    Boolean(process.env.NODE_TEST_CONTEXT)
  );
}

function getRateLimitStore() {
  const existing = globalThis[RATE_LIMIT_STORE_KEY];
  if (existing instanceof Map) {
    return existing;
  }
  const map = new Map();
  globalThis[RATE_LIMIT_STORE_KEY] = map;
  return map;
}

function extractClientIp(request) {
  const forwardedFor = request?.headers?.get?.("x-forwarded-for");
  if (typeof forwardedFor === "string" && forwardedFor.trim()) {
    return forwardedFor.split(",")[0].trim();
  }
  const realIp = request?.headers?.get?.("x-real-ip");
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return "local";
}

/**
 * Enforce an in-memory fixed-window rate limit per client IP and route prefix.
 */
export function enforceRateLimit(
  request,
  {
    keyPrefix = "api",
    limit = 30,
    windowMs = 60 * 1000,
    enforceInTests = false,
  } = {}
) {
  if (!enforceInTests && isRunningUnderNodeTest()) {
    return { ok: true };
  }

  const store = getRateLimitStore();
  const now = Date.now();
  const key = `${keyPrefix}:${extractClientIp(request)}`;
  const entry = store.get(key);

  if (!entry || entry.resetAt <= now) {
    if (store.has(key)) {
      store.delete(key);
    }
    store.set(key, { count: 1, resetAt: now + windowMs });
    while (store.size > MAX_TRACKED_KEYS) {
      const oldestKey = store.keys().next().value;
      if (oldestKey === undefined) break;
      store.delete(oldestKey);
    }
    return { ok: true };
  }

  if (entry.count >= limit) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          error: "Too many requests. Please wait a moment and try again.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfterSec),
          },
        }
      ),
    };
  }

  entry.count += 1;
  return { ok: true };
}
