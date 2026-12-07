# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-07

### Added
- Next.js App Router storefront with homepage (`/`), catalog filtering/sorting/search/pagination (`/products`), product detail pages (`/products/[handle]`), wishlist (`/wishlist`), checkout (`/checkout`), and order confirmation (`/order-success`).
- Server-verified Razorpay checkout flow (`/api/razorpay/create-order`, `/api/razorpay/verify-payment`), webhook reconciliation (`/api/razorpay/webhook`), and signed-cookie receipt lookup (`/api/razorpay/order-status`).
- Durable payment locking and verified order persistence in `src/lib/order-store.js` (supporting Upstash/Vercel Redis REST with atomic local JSON file fallback).
- Authoritative server-side cart/shipping calculation and shared customer payload validation (`src/lib/pricing.js`, `src/lib/validation.js`).
- Unit, API route, and SSR UI test suite (`npm test` covering 47 tests) and GitHub Actions CI workflow (`.github/workflows/ci.yml`).

### Changed
- Standardized UI primitive `cn` imports on `@/lib/utils`, memoized `CartContext.Provider` value, and extracted shared API JSON body parsing (`parseJsonObjectBody`) and payment matching helpers.
- Removed superseded in-memory lock helpers, unused `STORAGE_KEYS`, and unused catalog fields.
