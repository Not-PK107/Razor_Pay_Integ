# Razorpay Shop

Modern Next.js 15 e-commerce storefront with dark-by-default theming, server-calculated INR pricing, and HMAC SHA256 verified Razorpay checkout.

[![CI](https://github.com/Not-PK107/Razor_Pay_Integ/actions/workflows/ci.yml/badge.svg)](https://github.com/Not-PK107/Razor_Pay_Integ/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Not-PK107/Razor_Pay_Integ)](https://github.com/Not-PK107/Razor_Pay_Integ/releases/latest)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-base--sera-18181B?style=flat)](https://ui.shadcn.com/)

**Live Demo:** [https://razor-pay-integ-mivcglej.onslate.in](https://razor-pay-integ-mivcglej.onslate.in)

## Highlights

- **Storefront & Discovery:** Catalog filtering, keyword search, sorting, pagination, wishlist, slide-over bag (`CartDrawer`), and light/dark theme toggle (dark by default).
- **Server-Verified Razorpay Checkout:** Authoritative server pricing (`/api/razorpay/create-order`), signed `orderToken` integrity checks, Razorpay API capture & HMAC SHA256 verification (`/api/razorpay/verify-payment`), webhook reconciliation (`/api/razorpay/webhook`), and `HttpOnly` signed receipt recovery (`/api/razorpay/order-status`).
- **Storage & Protection:** Supports Redis REST (`UPSTASH_REDIS_REST_*` / `KV_REST_API_*`) or local atomic JSON fallback (`.data/razorpay-store.json`), with per-IP rate limiting, bounded payloads, and security headers.

## Quick Start

Requires **Node.js 22+**, **npm**, and Razorpay Test/Live API keys.

```bash
npm install
cp .env.example .env.local   # Add RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET
npm run dev                  # http://localhost:3000
```

Verify before deploying: `npm run lint && npm test && npm run build`.

## Environment Variables

| Variable | Required | Notes |
| --- | --- | --- |
| `RAZORPAY_KEY_ID` | Yes | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | Yes | Server-only Key Secret for SDK calls & HMAC verification |
| `RAZORPAY_WEBHOOK_SECRET` | Recommended | Verifies `x-razorpay-signature` on `/api/razorpay/webhook` |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Optional | Enables distributed payment locks & order persistence (`KV_REST_API_*` also supported) |

## Deployment

Deploy as a single full-stack Next.js application so storefront pages and `/api/razorpay/*` route handlers share the same origin.

### Option A: Zoho Catalyst Slate (Git-Based Next.js Hosting)

Catalyst Slate hosts Next.js SSR apps directly from your Git repository with auto-builds on push and preview URLs (`*.onslate.in`, `*.onslate.com`, etc.).

1. **Connect Repository:** In the Catalyst Console, open **Slate**, connect your GitHub repository, and select **Next.js** as the framework (`npm run build`). Or deploy via Catalyst CLI:
   ```bash
   catalyst deploy slate <app-name> -ni
   ```
2. **Proxy & Asset Compatibility (Preconfigured):** `next.config.mjs` already sets `images: { unoptimized: true }` and `experimental: { validateRSCRequestHeaders: false }` to avoid image-optimizer issues and `307` RSC header validation redirects behind Slate/ZGS edge proxies.
3. **Configure Environment Variables:** Add `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in your Slate app environment settings. Because Slate builds may run across stateless/ephemeral instances, configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_*`) for durable idempotency locks and order receipts across requests.
4. **Webhook URL:** Point your Razorpay Dashboard webhook to `https://<your-subdomain>.onslate.in/api/razorpay/webhook` for `payment.captured`, `order.paid`, and `payment.failed`.

### Option B: Node.js / Vercel / Self-Hosted

1. Connect the repo (or run on a Node.js `22+` server) with build command `npm run build` and start command `npm run start`.
2. Set the server environment variables from `.env.example` (never commit `.env.local`).
3. For multi-instance or production traffic, pair Redis REST (or a primary SQL/NoSQL database) with `src/lib/catalog.js` and `src/lib/order-store.js` instead of the local `.data/razorpay-store.json` file fallback.

> See [CHANGELOG.md](./CHANGELOG.md) for release history.
