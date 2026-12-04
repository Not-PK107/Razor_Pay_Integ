import { Suspense } from "react";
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
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <Skeleton className="aspect-[4/5] w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </div>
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
