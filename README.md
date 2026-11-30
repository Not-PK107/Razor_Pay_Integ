# Shop

**A modern Next.js e-commerce storefront with server-verified Razorpay checkout and shadcn/ui.**

Shop is a full-stack e-commerce application built with the Next.js App Router, React 19, Tailwind CSS v4, Base UI / shadcn/ui, and the official Razorpay Node.js SDK. It pairs a minimal, responsive storefront UI with authoritative server-side cart pricing and HMAC SHA256 payment verification.

[![Next.js](https://img.shields.io/badge/Next.js-16.4.6-000000?style=flat&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19.3.0-149ECA?style=flat&logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3.3-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Razorpay](https://img.shields.io/badge/Razorpay-2.9.8-0C2451?style=flat&logo=razorpay&logoColor=white)](https://razorpay.com/docs/)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-base--luma-18181B?style=flat)](https://ui.shadcn.com/)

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
- [Application Workflow & Folder Structure](#application-workflow--folder-structure)
- [Configuration Notes](#configuration-notes)
- [Troubleshooting](#troubleshooting)

---

## Architecture Overview

- **Next.js App Router (`src/app/`):** Renders the storefront pages (`/` home, `/products`, `/products/[handle]`, `/wishlist`, `/checkout`, `/order-success`) and hosts the server-only Razorpay API routes.
- **Catalog & Authoritative Pricing (`src/lib/catalog.js`, `src/lib/pricing.js`):** Defines the curated INR catalog (8 multi-variant products across 4 categories) and computes line totals, shipping thresholds (`₹99` standard shipping, free at `₹999+`), and payable amounts in paise on both client preview and server.
- **Session State (`src/components/cart/CartProvider.jsx`):** Manages cart items, quantities, slide-over shopping bag (`CartDrawer`), wishlist, and verified order receipts in React context across client-side navigation. Full page refreshes reset session state cleanly (`localStorage` keys are cleared on mount).
- **Razorpay Server Integration (`src/lib/razorpay.js`):** Uses `server-only`, the `razorpay` Node.js SDK, `crypto.timingSafeEqual` HMAC SHA256 verification, signed order integrity tokens, and an in-memory processed payment/order registry to prevent tampered amounts and duplicate submissions.

---

## Documentation Links

- [Next.js App Router Documentation](https://nextjs.org/docs/app)
- [Razorpay Node.js SDK & Orders API](https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/)
- [Razorpay Payment Signature Verification](https://razorpay.com/docs/payments/server-integration/nodejs/payment-gateway/build-integration/#step-4-verify-payment-signature)
- [shadcn/ui Documentation](https://ui.shadcn.com/docs)

---

## Getting Started

### Prerequisites

- **Node.js** `20+` (verified on `v26.13.0`)
- **npm** (this repository uses `package-lock.json`; verified on `11.20.0`)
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
| `RAZORPAY_KEY_ID` | Yes | Server (public key passed to Checkout) | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`) used to initialize the Razorpay client and open the browser Checkout modal. |
| `RAZORPAY_KEY_SECRET` | Yes | Server-only | Razorpay Key Secret used strictly on the server to authenticate Razorpay SDK requests and compute HMAC SHA256 signatures. Never exposed to the browser. |

### 3. Run the Development Server

Start the local development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

For production verification:

```bash
npm run lint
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

## Application Workflow & Folder Structure

### Payment Verification Flow

1. User submits shipping details on `/checkout`.
2. Frontend sends `{ items: [{ productId, variantId, quantity }], customer }` to `POST /api/razorpay/create-order` (client prices are never sent or trusted).
3. Server validates customer fields and product variants via `calculateAuthoritativeCart`, creates a Razorpay Order (`amount` in paise, `INR`), signs an HMAC SHA256 `orderToken`, and returns `{ keyId, razorpayOrderId, amount, currency, orderToken, summary }`.
4. Browser opens Razorpay Checkout (`window.Razorpay`).
5. On gateway success, frontend sends `{ razorpay_order_id, razorpay_payment_id, razorpay_signature, orderToken, items, customer }` to `POST /api/razorpay/verify-payment`.
6. Server checks for duplicate payment/order IDs, verifies `razorpay_signature` and `orderToken` using `crypto.timingSafeEqual`, fetches the payment from Razorpay (`client.payments.fetch`) to confirm status (`captured` or `authorized`), amount, and currency, and returns the verified order.
7. Frontend records the verified order in session state, clears the bag, and navigates to `/order-success?orderId=...`.

### Project Structure

```text
├── .env.example                          # Razorpay environment variable template
├── components.json                       # shadcn/ui configuration (base-luma, olive, JSX)
├── eslint.config.mjs                     # ESLint configuration (eslint-config-next)
├── jsconfig.json                         # Path alias (@/* -> ./src/*)
├── next.config.mjs                       # Next.js + Turbopack CSS loader config
├── package.json                          # Scripts and dependencies (npm)
├── public/
│   └── images/products/                  # Local studio product photography (.jpg)
└── src/
    ├── app/
    │   ├── api/razorpay/
    │   │   ├── create-order/route.js     # Authoritative order creation endpoint
    │   │   └── verify-payment/route.js   # HMAC SHA256 & Razorpay API verification
    │   ├── checkout/page.js              # Shipping form & Razorpay Checkout runner
    │   ├── order-success/page.js         # Verified order confirmation receipt
    │   ├── products/                     # Catalogue index and [handle] detail pages
    │   ├── wishlist/page.js              # Saved wishlist products
    │   ├── globals.css                   # Tailwind v4 theme & storefront tokens
    │   ├── layout.js                     # Root layout, Geist fonts, CartProvider
    │   └── page.js                       # Storefront homepage
    ├── components/
    │   ├── cart/                         # CartProvider (store state) & CartDrawer
    │   ├── layout/                       # SiteHeader & SiteFooter
    │   ├── product/                      # ProductCard, Gallery, Details, Sort, Wishlist
    │   └── ui/                           # shadcn/ui primitives (@base-ui/react)
    └── lib/
        ├── catalog.js                    # Seeded products, categories, filter/sort helpers
        ├── format.js                     # INR currency formatter & HTML stripper
        ├── pricing.js                    # Authoritative cart & shipping calculation
        ├── razorpay.js                   # Server-only SDK client, HMAC, & validation
        ├── storage.js                    # SSR-safe browser storage helpers
        └── utils.js                      # Utility exports
```

---

## Configuration Notes

- **Styling & Theme Tokens:** Design tokens and surface utilities (`storefront-container`, `storefront-surface-hero`, `storefront-shadow-card`, dark mode variables) live in `src/app/globals.css` and integrate with `components.json` (`base-luma` preset).
- **Shipping & Limits:** `FREE_SHIPPING_THRESHOLD` (`999`), `STANDARD_SHIPPING_FEE` (`99`), and `MAX_ITEM_QUANTITY` (`99`) can be adjusted in `src/lib/pricing.js`.

---

## Deployment

This application can be deployed using Zoho Catalyst. Depending on the application architecture, you can choose one of the following deployment approaches.

### 1. Deploy using Zoho Catalyst Slate

For the current Next.js application, Zoho Catalyst Slate can be used to deploy the complete project directly from a GitHub repository.

**Steps:**

1. Push the project source code to a GitHub repository.
2. Log in to the [Zoho Catalyst Console](https://console.catalyst.zoho.in/).
3. Open your Catalyst project and navigate to Slate.
4. Choose the option to deploy from a GitHub repository.
5. Connect your repository and configure the application settings.
6. Select the appropriate Next.js runtime and configure the build and start commands:
   - Build: `npm run build`
   - Start: `npm run start`
7. Add the required environment variables through the deployment settings.
8. Start the deployment and monitor the build logs.
9. Once deployment is successful, access the application through the generated deployment URL.

### 2. Deploy using Zoho Catalyst AppSail (Separate Backend Architecture)

If you choose to separate the frontend and backend into independent applications, Zoho Catalyst AppSail can be used to deploy the backend as a standalone service.

**Steps:**

1. Separate the backend APIs and business logic from the frontend application.
2. Prepare the backend as an independently runnable application.
3. Configure the required runtime, dependencies, and startup command.
4. Install and configure the Zoho Catalyst CLI.
5. Initialize or associate the backend with your Catalyst project.
6. Configure the AppSail service and required environment variables.
7. Deploy the backend using the supported AppSail deployment workflow.
8. Obtain the deployed backend API URL.
9. Configure the frontend to communicate with the deployed backend.
10. Update CORS settings and production environment variables as required.

**Important:** Keep API keys, payment credentials, and other sensitive configuration values in environment variables. Never commit secret credentials to your GitHub repository.

For additional information, refer to the [Zoho Catalyst Documentation](https://docs.catalyst.zoho.com/).

---

## Troubleshooting

- **`401 Authentication failed` on `/api/razorpay/create-order`:**
  Verify that `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env.local` are an active, matching pair from the same Razorpay mode (Test or Live), with no extra quotes or spaces, then restart `npm run dev`.
- **`503 Payment gateway is not configured on the server`:**
  Ensure `.env.local` exists in the project root and replaces the placeholder values from `.env.example`.
- **`next build` fails to download Google Fonts (`Geist` / `Geist Mono`):**
  `src/app/layout.js` loads `Geist` and `Geist_Mono` via `next/font/google`. Make sure the build environment has outbound HTTPS access to `fonts.googleapis.com`.
- **Cart or checkout form resets on browser reload:**
  By design, `CartProvider` keeps cart, wishlist, and session orders in React memory and clears stored browser keys on page refresh.
