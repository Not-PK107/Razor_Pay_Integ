# Shop

**A modern Next.js e-commerce storefront with server-verified Razorpay checkout and shadcn/ui.**

Shop is a full-stack e-commerce application built with the Next.js App Router, React 19, Tailwind CSS v4, Base UI / shadcn/ui, and the official Razorpay Node.js SDK. It pairs a minimal, responsive storefront UI with authoritative server-side cart pricing and HMAC SHA256 payment verification.

[![CI](https://github.com/Not-PK107/Razor_Pay_Integ/actions/workflows/ci.yml/badge.svg)](https://github.com/Not-PK107/Razor_Pay_Integ/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Not-PK107/Razor_Pay_Integ)](https://github.com/Not-PK107/Razor_Pay_Integ/releases/latest)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-base--sera-18181B?style=flat)](https://ui.shadcn.com/)

---

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Documentation Links](#documentation-links)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [1. Install Dependencies](#1-install-dependencies)
  - [2. Configure Razorpay Credentials](#2-configure-razorpay-credentials)
  - [3. Run the Development Server](#3-run-the-development-server)
- [Key Features](#key-features)
- [Folder Structure](#folder-structure)
- [Configuration Notes](#configuration-notes)
- [Production Database Integration](#production-database-integration)
- [Deployment](#deployment)
- [Versioning & Releases](#versioning--releases)
- [Troubleshooting](#troubleshooting)
- [License](#license)

---

## Architecture Overview

- **Next.js App Router (`src/app/`):** Renders the storefront pages (`/` home, `/products`, `/products/[handle]`, `/wishlist`, `/checkout`, `/order-success`) and hosts the server-only Razorpay API routes.
- **Catalog & Authoritative Pricing (`src/lib/catalog.js`, `src/lib/pricing.js`):** Defines the seeded INR catalog (8 multi-variant products across 4 categories) and computes line totals, shipping thresholds (`₹99` standard shipping, free at `₹999+`), and payable amounts in paise on both client preview and server. *(In production, product catalog and stock levels should be backed by a database.)*
- **Session & Browser Persistence (`src/components/cart/CartProvider.jsx`, `src/lib/storage.js`):** Currently manages cart items, slide-over shopping bag (`CartDrawer`), wishlist, sort preferences, and client-side order receipts in React context backed by browser `localStorage` for local/demo convenience, alongside server-backed receipt recovery on `/order-success` via an `HttpOnly` signed cookie (`/api/razorpay/order-status`). *(For production, replace `localStorage` persistence with database-backed user carts, wishlists, and order history.)*
- **Razorpay Server Integration (`src/lib/razorpay.js`, `src/lib/order-store.js`):** Uses `server-only`, the `razorpay` Node.js SDK, `crypto.timingSafeEqual` HMAC SHA256 verification, signed order integrity tokens (binding order ID, payable amount, items, and customer details), `captured` payment checks, a Razorpay webhook handler (`/api/razorpay/webhook`), and a payment/order store (Redis REST when `UPSTASH_REDIS_REST_*` / `KV_REST_API_*` is configured, or atomic file-backed storage in `.data/razorpay-store.json` for local/single-node setups). *(For production deployments, integrate a durable relational or document database alongside idempotency locking.)*

---

## Documentation Links

- [Next.js App Router Documentation](https://nextjs.org/docs/app)
- [Razorpay Node.js SDK & Orders API](https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/)
- [Razorpay Payment Signature Verification](https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/#step-4-verify-payment-signature)
- [shadcn/ui Documentation](https://ui.shadcn.com/docs)

---

## Getting Started

### Prerequisites

- **Node.js** `22+`
- **npm** (this repository uses `package-lock.json`)
- A **Razorpay** account with Test or Live API keys from **Account & Settings → API Keys**

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Razorpay Credentials

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

Populate `.env.local` with your Razorpay keys:

```env
RAZORPAY_KEY_ID=rzp_test_your_key_id_here
RAZORPAY_KEY_SECRET=your_razorpay_key_secret_here
```

| Variable | Required | Scope | Description |
| --- | --- | --- | --- |
| `RAZORPAY_KEY_ID` | Yes | Server (returned to browser by `/api/razorpay/create-order`) | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) used to initialize the Razorpay client and open the browser Checkout modal. |
| `RAZORPAY_KEY_SECRET` | Yes | Server-only | Razorpay Key Secret used strictly on the server to authenticate Razorpay SDK requests and compute HMAC SHA256 signatures. Never exposed to the browser. |
| `RAZORPAY_WEBHOOK_SECRET` | Optional (recommended for production) | Server-only | Razorpay Webhook Secret used to verify `x-razorpay-signature` on `/api/razorpay/webhook` (`payment.captured`, `order.paid`, `payment.failed`). |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional (multi-instance / serverless) | Server-only | Enables distributed locks and persistent order storage via Redis REST (`KV_REST_API_*` is also supported). Defaults to local atomic file storage (`.data/razorpay-store.json`). |

### 3. Run the Development Server

Start the local development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

For production verification:

```bash
npm run lint
npm test
npm run build
npm run start
```

---

## Key Features

### Storefront & Discovery
- **Homepage (`/`):** Store hero banner and 4-column `Latest Products` showcase.
- **Product Catalogue (`/products`):** Real-time category filtering (`Audio & Tech`, `Desk & Workspace`, `Carry & Travel`, `Home & Living`), keyword search (`?q=`), sorting (`Newest`, `Best Selling`, `Price: Low to High`, `Price: High to Low`, `Title: A–Z`), and pagination.
- **Product Detail Pages (`/products/[handle]`):** Multi-image gallery (`ProductGallery`), variant/option selector (`ToggleGroup`), stock badges, quantity stepper, wishlist toggle, and category-matched `You May Also Like` recommendations.

### Shopping Bag & Wishlist
- **Slide-Over Bag (`CartDrawer`):** Accessible from the sticky header (`SiteHeader`), with live item counts, quantity steppers (`1–99`), item removal, free-shipping progress (`₹999` threshold), and checkout link.
- **Wishlist (`/wishlist`):** One-click save/remove from product cards (`ProductCard`) and detail pages (`ProductDetailsClient`).

### Checkout & Order Confirmation
- **Checkout (`/checkout`):** Validated contact and shipping address form, itemized order summary, and Razorpay Checkout modal integration (`https://checkout.razorpay.com/v1/checkout.js`) with handling for payment failure and modal dismissal.
- **Order Confirmation (`/order-success`):** Displays server-verified payment references (`razorpayPaymentId`, `razorpayOrderId`), itemized totals, and shipping summary.

---

## Folder Structure

```text
├── .env.example                          # Razorpay environment variable template
├── components.json                       # shadcn/ui configuration (base-sera, mist, remixicon, JSX)
├── eslint.config.mjs                     # ESLint configuration (eslint-config-next)
├── jsconfig.json                         # Path alias (@/* -> ./src/*)
├── next.config.mjs                       # Next.js configuration
├── package.json                          # Scripts and dependencies (npm)
├── postcss.config.mjs                    # Tailwind CSS v4 PostCSS plugin configuration
├── public/
│   └── images/products/                  # Local studio product photography (.jpg)
└── src/
    ├── app/
    │   ├── api/razorpay/
    │   │   ├── create-order/route.js     # Authoritative order creation endpoint
    │   │   ├── order-status/route.js     # Signed-cookie order receipt recovery endpoint
    │   │   ├── verify-payment/route.js   # HMAC SHA256 & Razorpay API verification
    │   │   └── webhook/route.js          # Razorpay webhook reconciliation endpoint
    │   ├── checkout/page.js              # Shipping form, Razorpay Checkout & retry recovery
    │   ├── order-success/page.js         # Verified order confirmation receipt
    │   ├── products/                     # Catalogue index and [handle] detail pages
    │   ├── wishlist/page.js              # Saved wishlist products
    │   ├── error.js                      # Global storefront error boundary
    │   ├── globals.css                   # Tailwind v4 theme & storefront tokens
    │   ├── layout.js                     # Root layout, Geist fonts, CartProvider
    │   ├── loading.js                    # Root route loading skeleton
    │   ├── not-found.js                  # 404 page
    │   └── page.js                       # Storefront homepage
    ├── components/
    │   ├── cart/                         # CartProvider (store state) & CartDrawer
    │   ├── layout/                       # SiteHeader & SiteFooter
    │   ├── product/                      # ProductCard, Gallery, Details, Sort, Wishlist
    │   └── ui/                           # shadcn/ui primitives (@base-ui/react)
    └── lib/
        ├── catalog.js                    # Seeded products, categories, filter/sort helpers
        ├── format.js                     # INR currency formatter & HTML stripper
        ├── order-store.js                # Durable payment locks & order store (Redis REST / file / memory)
        ├── pricing.js                    # Authoritative cart & shipping calculation
        ├── razorpay.js                   # Server-only SDK client, HMAC, & error helper
        ├── storage.js                    # Browser localStorage read/write helpers
        ├── utils.js                      # shadcn/ui cn utility re-export
        └── validation.js                 # Shared client/server customer validation
└── tests/
    ├── api/                              # Razorpay API route tests
    ├── helpers/                          # Node ESM/JSX test loader hooks
    ├── lib/                              # Catalog, pricing, storage, validation & crypto tests
    └── ui/                               # SSR component & page tests
```

---

## Configuration Notes

- **Styling & Theme Tokens:** Design tokens and surface utilities (`storefront-container`, `storefront-surface-hero`, `storefront-shadow-card`, dark mode variables) live in `src/app/globals.css` and integrate with `components.json` (`base-sera` preset).
- **Shipping & Limits:** `FREE_SHIPPING_THRESHOLD` (`999`), `STANDARD_SHIPPING_FEE` (`99`), and `MAX_ITEM_QUANTITY` (`99`) can be adjusted in `src/lib/pricing.js`.

---

## Production Database Integration

As currently built, this project is configured for local development and demonstration without a primary database:

- **Client state (`src/lib/storage.js`):** Cart items, wishlist entries, sort preferences, and client-side order receipts are stored in browser `localStorage`, which is scoped to a single browser and lost if site data is cleared.
- **Product catalog (`src/lib/catalog.js`):** Products, variants, prices, and stock indicators are defined statically in code rather than managed dynamically.
- **Order & payment store (`src/lib/order-store.js`):** Server-side payment locks and order records default to a local JSON file (`.data/razorpay-store.json`) on single-node setups or Redis REST (`UPSTASH_REDIS_REST_*` / `KV_REST_API_*`) for ephemeral/TTL coordination.

**Before deploying to production**, you should integrate a persistent database (such as **PostgreSQL** with Prisma or Drizzle, **MySQL**, or **MongoDB**) to handle:

1. **Orders, Payments & Webhook Audit Trail:** Persist created orders, Razorpay `order_id` / `payment_id` mappings, customer shipping details, payment verification status, and webhook events (`payment.captured`, `order.paid`, `payment.failed`) with transactional guarantees and idempotency checks.
2. **Dynamic Catalog & Inventory Management:** Move product pricing, variants, and real-time stock quantities into the database so inventory can be decremented atomically when payments are captured.
3. **Cross-Device Carts, Wishlists & Order History:** Pair database persistence with user authentication/session management so carts, wishlists, and past order receipts are preserved across browsers and devices instead of relying on `localStorage`.

---

## Deployment

Deploy as a single full-stack Next.js application (Node.js runtime) so the storefront pages and `/api/razorpay/*` route handlers run together on the same origin.

1. Push the repository to your Git provider (or connect it to your Node.js hosting platform such as Vercel, Zoho Catalyst, or a Node server).
2. Provision your production database (and optionally Redis REST for distributed payment locks) and configure the corresponding connection environment variables.
3. Configure the build and start commands:
   - Build: `npm run build`
   - Start: `npm run start`
4. Set the required server environment variables in your hosting dashboard:
   - `RAZORPAY_KEY_ID`
   - `RAZORPAY_KEY_SECRET`
   - `RAZORPAY_WEBHOOK_SECRET` *(recommended in production)*

**Important:** Keep API keys, database connection strings, and payment credentials in environment variables. Never commit `.env.local` or secret credentials to your repository.

---

## Versioning & Releases

This project follows [Semantic Versioning](https://semver.org/) (`MAJOR.MINOR.PATCH`) with release history tracked in [CHANGELOG.md](./CHANGELOG.md):

1. Move release notes from `[Unreleased]` into a new dated version section in `CHANGELOG.md`.
2. Bump the package version (syncing `package.json` and `package-lock.json`) and create a Git tag:
   ```bash
   npm version patch   # or minor / major
   ```
3. Push the release commit and tag to trigger CI verification on the tag:
   ```bash
   git push origin main --follow-tags
   ```

---

## Troubleshooting

- **`401 Payment gateway authentication failed` on `/api/razorpay/create-order`:**
  Verify that `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env.local` are an active, matching pair from the same Razorpay mode (Test or Live), with no extra quotes or spaces, then restart `npm run dev`.
- **`503 Payment gateway is not configured on the server`:**
  Ensure `.env.local` exists in the project root and replaces the placeholder values from `.env.example`.
- **`next build` fails to download Google Fonts (`Geist` / `Geist Mono`):**
  `src/app/layout.js` loads `Geist` and `Geist_Mono` via `next/font/google`. Make sure the build environment has outbound HTTPS access to `fonts.googleapis.com`.
- **Missing `/order-success` receipt after clearing browser storage:**
  Verified orders are persisted in `localStorage` and also backed by the server store via an `HttpOnly` signed receipt cookie (`/api/razorpay/order-status`). If a browser blocks cookies and storage is cleared, the receipt cannot be recovered without logging in.

---

## License

This repository is marked `"private": true` in `package.json` and is provided for demonstration and educational use.
