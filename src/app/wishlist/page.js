"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Heart } from "lucide-react";
import { useWishlist } from "@/components/cart/CartProvider";
import { DEFAULT_PRODUCTS } from "@/lib/catalog";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCard } from "@/components/product/ProductCard";

export default function WishlistPage() {
  const { isHydrated, wishlist } = useWishlist();

  const savedProducts = useMemo(() => {
    const savedSet = new Set(wishlist);
    return DEFAULT_PRODUCTS.filter((product) => savedSet.has(product.id));
  }, [wishlist]);

  return (
    <div className="storefront-container storefront-section">
      <div className="mb-8 space-y-2 border-b border-border pb-8">
        <p className="storefront-kicker">Saved Items</p>
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Wishlist
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Products saved in your browser for quick access later.
        </p>
      </div>

      {!isHydrated ? (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-3">
              <Skeleton className="aspect-[4/5] w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/3" />
            </div>
          ))}
        </div>
      ) : savedProducts.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {savedProducts.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Heart />
            </EmptyMedia>
            <EmptyTitle>Your wishlist is empty</EmptyTitle>
            <EmptyDescription>
              Tap the heart icon on any product to save it here.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link href="/products" className={buttonVariants()}>
              Browse Products
              <ArrowRight className="size-4" />
            </Link>
          </EmptyContent>
        </Empty>
      )}
    </div>
  );
}
