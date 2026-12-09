import { Suspense } from "react";
import { ProductGridSkeleton } from "@/components/product/ProductGridSkeleton";
import { ProductsCatalogClient } from "@/components/product/ProductsCatalogClient";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata = {
  title: "All Products",
  description:
    "Browse curated products with category filtering, sorting, and instant Razorpay checkout.",
};

function ProductsFallback() {
  return (
    <div className="flex flex-col">
      <section className="storefront-surface-hero storefront-section border-b border-border">
        <div className="storefront-container space-y-4">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-5 w-96 max-w-full" />
        </div>
      </section>
      <section className="storefront-container storefront-section">
        <ProductGridSkeleton count={8} />
      </section>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<ProductsFallback />}>
      <ProductsCatalogClient />
    </Suspense>
  );
}
