import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  SHOP_INFO,
  filterAndSortProducts,
} from "@/lib/catalog";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CollectionCard } from "@/components/collection/CollectionCard";
import { ProductCard } from "@/components/product/ProductCard";

export default function HomePage() {
  const products = filterAndSortProducts(DEFAULT_PRODUCTS, {
    sort: "CREATED_AT",
  }).slice(0, 12);
  const categories = DEFAULT_CATEGORIES;

  return (
    <div className="flex flex-col">
      {/* Store Hero */}
      <section className="storefront-surface-hero storefront-section border-b border-border">
        <div className="storefront-container">
          <div className="max-w-3xl space-y-5">
            <h1 className="storefront-heading text-4xl font-semibold sm:text-5xl">
              {SHOP_INFO.name}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
              {SHOP_INFO.description}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/products"
                className={buttonVariants({
                  size: "lg",
                  className: "gap-2 px-6",
                })}
              >
                Browse All Products
                <ArrowRight className="size-4" />
              </Link>
              <Link
                href="/collections"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "gap-2 px-6",
                })}
              >
                Explore Collections
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Latest Products */}
      <section className="storefront-container storefront-section">
        <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <h2 className="storefront-heading text-2xl font-semibold sm:text-3xl">
              Latest Products
            </h2>
            <p className="text-sm text-muted-foreground">
              Showing curated essentials from {SHOP_INFO.name}.
            </p>
          </div>
          <Link
            href="/products"
            className={buttonVariants({
              variant: "outline",
              size: "sm",
              className: "gap-1.5 self-start sm:self-auto",
            })}
          >
            All Products
            <ArrowRight className="size-4" />
          </Link>
        </div>

        {products.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
            {products.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                eager={index < 4}
              />
            ))}
          </div>
        ) : (
          <Empty className="border py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Package />
              </EmptyMedia>
              <EmptyTitle>No products available</EmptyTitle>
              <EmptyDescription>
                Check back shortly for newly added catalog items.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>

      {/* Curated Collections */}
      {categories.length > 0 && (
        <section className="storefront-container border-t border-border pb-16 pt-12">
          <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-1">
              <p className="storefront-kicker">Browse By Category</p>
              <h2 className="storefront-heading text-2xl font-semibold sm:text-3xl">
                Collections
              </h2>
            </div>
            <Link
              href="/collections"
              className={buttonVariants({
                variant: "outline",
                size: "sm",
                className: "gap-1.5 self-start sm:self-auto",
              })}
            >
              View All Collections
              <ArrowRight className="size-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((collection) => (
              <CollectionCard key={collection.id} collection={collection} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
