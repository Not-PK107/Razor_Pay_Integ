import Link from "next/link";
import { Separator } from "@/components/ui/separator";

export function SiteFooter({
  shopName = "Kanso Storefront",
  shopDescription = "",
}) {
  return (
    <footer className="storefront-surface-footer border-t border-border">
      <div className="storefront-container py-12 lg:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="space-y-3 md:col-span-6">
            <Link
              href="/"
              className="font-heading inline-flex items-center gap-2 text-base font-semibold tracking-tight"
            >
              <span className="flex size-7 items-center justify-center rounded-(--storefront-radius-badge) bg-primary text-xs font-bold text-primary-foreground">
                {shopName.slice(0, 1).toUpperCase()}
              </span>
              <span>{shopName}</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
              {shopDescription ||
                `Official online storefront for ${shopName}, powered by Next.js and Razorpay.`}
            </p>
          </div>

          <div className="space-y-3 md:col-span-3">
            <h3 className="storefront-kicker">Catalogue</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  href="/products"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  All Products
                </Link>
              </li>
              <li>
                <Link
                  href="/collections"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Collections
                </Link>
              </li>
              <li>
                <Link
                  href="/wishlist"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Wishlist
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3 md:col-span-3">
            <h3 className="storefront-kicker">Account &amp; Sort</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/orders"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Order History
                </Link>
              </li>
              <li>
                <Link
                  href="/products?sort=BEST_SELLING"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Best Selling
                </Link>
              </li>
              <li>
                <Link
                  href="/products?sort=PRICE_ASC"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Price: Low to High
                </Link>
              </li>
              <li>
                <Link
                  href="/products?sort=PRICE_DESC"
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  Price: High to Low
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <Separator className="my-8" />

        <div className="flex flex-col items-start justify-between gap-4 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            &copy; {new Date().getFullYear()} {shopName}. All rights reserved.
          </p>
          <p>Secure checkout powered by Razorpay.</p>
        </div>
      </div>
    </footer>
  );
}
