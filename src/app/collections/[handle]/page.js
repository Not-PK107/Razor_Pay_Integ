import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Package } from "lucide-react";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  filterAndSortProducts,
  getCategoryByHandleFromList,
} from "@/lib/catalog";
import { stripHtml } from "@/lib/format";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductSortSelect } from "@/components/product/ProductSortSelect";

const COLLECTION_SORT_OPTIONS = [
  { value: "BEST_SELLING", label: "Featured" },
  { value: "CREATED_AT", label: "Newest" },
  { value: "PRICE_ASC", label: "Price: Low to High" },
  { value: "PRICE_DESC", label: "Price: High to Low" },
  { value: "TITLE", label: "Title: A–Z" },
];

export async function generateMetadata({ params }) {
  const { handle } = await params;
  const collection = getCategoryByHandleFromList(handle, DEFAULT_CATEGORIES);

  if (!collection) {
    return { title: "Collection Not Found" };
  }

  return {
    title: collection.seo?.title || collection.title,
    description:
      collection.seo?.description ||
      stripHtml(collection.description).slice(0, 160) ||
      collection.title,
  };
}

export default async function CollectionDetailPage({ params, searchParams }) {
  const { handle } = await params;
  const resolvedSearchParams = await searchParams;
  const sortParam =
    typeof resolvedSearchParams?.sort === "string"
      ? resolvedSearchParams.sort
      : "BEST_SELLING";

  const activeSort =
    COLLECTION_SORT_OPTIONS.find((opt) => opt.value === sortParam) ||
    COLLECTION_SORT_OPTIONS[0];

  const collection = getCategoryByHandleFromList(handle, DEFAULT_CATEGORIES);
  if (!collection) {
    notFound();
  }

  const products = filterAndSortProducts(DEFAULT_PRODUCTS, {
    category: handle,
    sort: activeSort.value,
  });

  return (
    <div className="storefront-container py-8 lg:py-12">
      <Breadcrumb className="mb-6">
        <BreadcrumbList className="text-xs sm:text-sm">
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/" />}>Home</BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbLink render={<Link href="/collections" />}>
              Collections
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="truncate font-medium">
              {collection.title}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      {/* Collection Header */}
      <Card className="storefront-surface-hero mb-10 gap-0 py-0 shadow-(--storefront-shadow-card)">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
          <div className="space-y-3 p-6 sm:p-8 md:col-span-8 lg:p-10">
            <p className="storefront-kicker">Collection</p>
            <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
              {collection.title}
            </h1>
            {collection.description && (
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                {collection.description}
              </p>
            )}
          </div>

          {collection.image?.url && (
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted md:col-span-4 md:h-full md:min-h-48">
              <Image
                src={collection.image.url}
                alt={collection.image.altText || collection.title}
                fill
                loading="eager"
                sizes="(min-width: 768px) 33vw, 100vw"
                className="object-cover"
              />
            </div>
          )}
        </div>
      </Card>

      {/* Controls */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          Showing {products.length}{" "}
          {products.length === 1 ? "product" : "products"}
        </p>

        <Suspense fallback={null}>
          <ProductSortSelect
            basePath={`/collections/${handle}`}
            options={COLLECTION_SORT_OPTIONS}
            currentSort={activeSort.value}
          />
        </Suspense>
      </div>

      {products.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
          {products.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Package />
            </EmptyMedia>
            <EmptyTitle>No products in this collection yet</EmptyTitle>
            <EmptyDescription>
              Check back soon or explore our full product catalogue.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              href="/products"
              className={buttonVariants({ variant: "outline" })}
            >
              Browse All Products
            </Link>
          </EmptyContent>
        </Empty>
      )}
    </div>
  );
}
