"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Package, Search, X } from "lucide-react";
import { usePreferences } from "@/components/cart/CartProvider";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_PRODUCTS,
  filterAndSortProducts,
} from "@/lib/catalog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductSortSelect } from "@/components/product/ProductSortSelect";

const PRODUCT_SORT_OPTIONS = [
  { value: "CREATED_AT", label: "Newest" },
  { value: "BEST_SELLING", label: "Best Selling" },
  { value: "PRICE_ASC", label: "Price: Low to High" },
  { value: "PRICE_DESC", label: "Price: High to Low" },
  { value: "TITLE", label: "Title: A–Z" },
];

const PAGE_SIZE = 12;

export function ProductsCatalogClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isHydrated, preferences, updatePreferences } = usePreferences();

  const queryText = (searchParams.get("q") || "").trim();
  const rawCategoryParam = (searchParams.get("category") || "")
    .trim()
    .toLowerCase();
  const categoryParam = rawCategoryParam === "all" ? "" : rawCategoryParam;
  const sortParam = searchParams.get("sort");
  const rawPage = Number(searchParams.get("page"));
  const pageParam =
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.trunc(rawPage) : 1;

  const activeSortValue =
    PRODUCT_SORT_OPTIONS.find((opt) => opt.value === sortParam)?.value ||
    (isHydrated &&
    PRODUCT_SORT_OPTIONS.some((opt) => opt.value === preferences.preferredSort)
      ? preferences.preferredSort
      : "CREATED_AT");

  useEffect(() => {
    if (
      isHydrated &&
      sortParam &&
      PRODUCT_SORT_OPTIONS.some((opt) => opt.value === sortParam) &&
      preferences.preferredSort !== sortParam
    ) {
      updatePreferences({ preferredSort: sortParam });
    }
  }, [isHydrated, sortParam, preferences.preferredSort, updatePreferences]);

  const filteredProducts = useMemo(
    () =>
      filterAndSortProducts(DEFAULT_PRODUCTS, {
        query: queryText,
        category: categoryParam,
        sort: activeSortValue,
      }),
    [queryText, categoryParam, activeSortValue]
  );

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(pageParam, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const paginatedProducts = filteredProducts.slice(
    startIndex,
    startIndex + PAGE_SIZE
  );

  function buildHref({
    nextQuery = queryText,
    nextCategory = categoryParam,
    nextSort = activeSortValue,
    nextPage = 1,
  } = {}) {
    const params = new URLSearchParams();
    if (nextQuery) params.set("q", nextQuery);
    if (nextCategory && nextCategory !== "all") {
      params.set("category", nextCategory);
    }
    if (nextSort && nextSort !== "CREATED_AT") {
      params.set("sort", nextSort);
    }
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs ? `/products?${qs}` : "/products";
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const nextQ = String(formData.get("q") || "").trim();
    router.push(buildHref({ nextQuery: nextQ, nextPage: 1 }));
  }

  const activeCategoryObj = DEFAULT_CATEGORIES.find(
    (cat) => cat.handle.toLowerCase() === categoryParam
  );

  return (
    <div className="flex flex-col">
      <section className="storefront-surface-hero storefront-section border-b border-border">
        <div className="storefront-container flex flex-col gap-6">
          <div className="space-y-2">
            <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
              {queryText
                ? `Search: "${queryText}"`
                : activeCategoryObj
                  ? activeCategoryObj.title
                  : "All Products"}
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
              {activeCategoryObj?.description ||
                "Explore our curated catalogue with instant category filtering and Razorpay checkout."}
            </p>
          </div>

          {/* Category Filters */}
          <nav
            className="flex flex-wrap items-center gap-2"
            aria-label="Product categories"
          >
            <Link
              href={buildHref({ nextCategory: "", nextPage: 1 })}
              className={buttonVariants({
                variant: !categoryParam ? "default" : "outline",
                size: "sm",
              })}
            >
              All
            </Link>
            {DEFAULT_CATEGORIES.map((cat) => {
              const isSelected = categoryParam === cat.handle.toLowerCase();
              return (
                <Link
                  key={cat.id}
                  href={buildHref({ nextCategory: cat.handle, nextPage: 1 })}
                  className={buttonVariants({
                    variant: isSelected ? "default" : "outline",
                    size: "sm",
                  })}
                >
                  {cat.title}
                </Link>
              );
            })}
          </nav>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <form
              onSubmit={handleSearchSubmit}
              className="flex w-full max-w-md items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  name="q"
                  key={queryText}
                  defaultValue={queryText}
                  aria-label="Search products"
                  placeholder="Search products..."
                  className="border-border bg-background pr-3 pl-9"
                />
              </div>
              <Button type="submit">Search</Button>
              {(queryText || categoryParam) && (
                <Link
                  href={buildHref({
                    nextQuery: "",
                    nextCategory: "",
                    nextPage: 1,
                  })}
                  aria-label="Clear filters"
                  className={buttonVariants({
                    variant: "outline",
                    size: "icon",
                  })}
                >
                  <X className="size-4" />
                </Link>
              )}
            </form>

            <div className="flex items-center gap-4">
              <span className="text-sm text-muted-foreground">
                {filteredProducts.length}{" "}
                {filteredProducts.length === 1 ? "product" : "products"}
              </span>
              <ProductSortSelect
                basePath="/products"
                options={PRODUCT_SORT_OPTIONS}
                currentSort={activeSortValue}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="storefront-container storefront-section">
        {paginatedProducts.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-4 sm:gap-6 md:grid-cols-3 lg:grid-cols-4">
            {paginatedProducts.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                eager={index < 4}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <Pagination className="mt-12 border-t pt-6">
              <PaginationContent className="w-full justify-between">
                <PaginationItem>
                  {safePage > 1 ? (
                    <PaginationPrevious
                      href={buildHref({ nextPage: safePage - 1 })}
                      text="Previous Page"
                      className="border border-border"
                    />
                  ) : (
                    <span />
                  )}
                </PaginationItem>
                <PaginationItem>
                  <span className="text-xs text-muted-foreground">
                    Page {safePage} of {totalPages}
                  </span>
                </PaginationItem>
                <PaginationItem>
                  {safePage < totalPages ? (
                    <PaginationNext
                      href={buildHref({ nextPage: safePage + 1 })}
                      text="Next Page"
                      className="border border-border"
                    />
                  ) : (
                    <span />
                  )}
                </PaginationItem>
              </PaginationContent>
            </Pagination>
          )}
        </>
      ) : (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Package />
            </EmptyMedia>
            <EmptyTitle>No matching products found</EmptyTitle>
            <EmptyDescription>
              Try adjusting your search keywords or category filter to view all
              products.
            </EmptyDescription>
          </EmptyHeader>
          {(queryText || categoryParam) && (
            <EmptyContent>
              <Link
                href="/products"
                className={buttonVariants({ variant: "outline" })}
              >
                Reset Filters
              </Link>
            </EmptyContent>
          )}
        </Empty>
      )}
      </section>
    </div>
  );
}
