import { Layers } from "lucide-react";
import { DEFAULT_CATEGORIES } from "@/lib/catalog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { CollectionCard } from "@/components/collection/CollectionCard";

export const metadata = {
  title: "Collections",
  description: "Explore curated product collections.",
};

export default function CollectionsPage() {
  const collections = DEFAULT_CATEGORIES;

  return (
    <div className="storefront-container storefront-section">
      <div className="mb-10 space-y-2 border-b border-border pb-8">
        <h1 className="storefront-heading text-3xl font-semibold sm:text-4xl">
          Collections
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Browse curated product groupings across audio, workspace, carry, and
          homeware.
        </p>
      </div>

      {collections.length > 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((collection) => (
            <CollectionCard key={collection.id} collection={collection} />
          ))}
        </div>
      ) : (
        <Empty className="border py-16">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Layers />
            </EmptyMedia>
            <EmptyTitle>No collections available</EmptyTitle>
            <EmptyDescription>
              Check back soon for new curated collections.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
