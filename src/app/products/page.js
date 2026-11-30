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
    <div className="storefront-container storefront-section">
      <div className="space-y-8">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <Skeleton className="aspect-[4/5] w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </div>
      </div>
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
