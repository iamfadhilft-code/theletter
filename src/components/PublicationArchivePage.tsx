import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useSuspenseQuery } from "@tanstack/react-query";
import { SiteLayout } from "@/components/site/SiteLayout";
import { BlogCard } from "@/components/BlogCard";
import { EmptyState } from "@/components/shared";
import { publishedBlogsInfinite, publicationCategories } from "@/lib/queries";
import { PUBLICATION_META, type PublicationType } from "@/lib/types";
import { Search } from "lucide-react";

export function PublicationArchivePage({
  publicationType,
  eyebrow,
  title,
  searchPlaceholder,
  emptyTitle,
  emptyDescription,
  filteredEmptyDescription,
  icon,
  q,
  category,
}: {
  publicationType: PublicationType;
  eyebrow: string;
  title: string;
  searchPlaceholder: string;
  emptyTitle: string;
  emptyDescription: string;
  filteredEmptyDescription: string;
  icon: ReactNode;
  q?: string | undefined;
  category?: string | undefined;
}) {
  const navigate = useNavigate();
  const route = PUBLICATION_META[publicationType].route;
  const [searchInput, setSearchInput] = useState(q ?? "");

  const { data: categories } = useSuspenseQuery(publicationCategories(publicationType));
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery(
    publishedBlogsInfinite({ q, category, publicationType }),
  );

  const items = data?.pages.flat() ?? [];

  const applyFilter = (nextCategory?: string) => {
    navigate({
      to: route,
      search: {
        ...(q ? { q } : {}),
        ...(nextCategory ? { category: nextCategory } : {}),
      },
    });
  };

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim();
    navigate({
      to: route,
      search: {
        ...(trimmed ? { q: trimmed } : {}),
        ...(category ? { category } : {}),
      },
    });
  };

  return (
    <SiteLayout>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">{eyebrow}</p>
        <h1 className="font-display mt-1.5 text-3xl text-ink sm:text-4xl">{title}</h1>

        <form onSubmit={applySearch} className="mt-6 flex max-w-md gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-full border border-input bg-card py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary"
            />
          </div>
          <button
            type="submit"
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Search
          </button>
        </form>

        {categories.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => applyFilter()}
              className={
                !category
                  ? "rounded-full bg-primary px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary-foreground"
                  : "rounded-full border border-border bg-card px-4 py-2 text-xs font-bold uppercase tracking-wider text-foreground/70 hover:border-primary/40"
              }
            >
              All
            </button>
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => applyFilter(c)}
                className={
                  category === c
                    ? "rounded-full bg-primary px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary-foreground"
                    : "rounded-full border border-border bg-card px-4 py-2 text-xs font-bold uppercase tracking-wider text-foreground/70 hover:border-primary/40"
                }
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <div className="mt-8">
          {items.length === 0 ? (
            <EmptyState
              icon={icon}
              title={q || category ? "Nothing matched" : emptyTitle}
              description={q || category ? filteredEmptyDescription : emptyDescription}
              action={
                (q || category) && (
                  <Link to={route} className="text-sm font-semibold text-primary hover:underline">
                    Clear filters
                  </Link>
                )
              }
            />
          ) : (
            <>
              <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((item) => (
                  <BlogCard key={item.id} blog={item} />
                ))}
              </div>
              {hasNextPage && (
                <div className="mt-10 text-center">
                  <button
                    type="button"
                    onClick={() => fetchNextPage()}
                    disabled={isFetchingNextPage}
                    className="rounded-full border border-primary px-7 py-3 text-sm font-bold text-primary transition-colors hover:bg-primary hover:text-primary-foreground disabled:opacity-60"
                  >
                    {isFetchingNextPage ? "Loading…" : "Load more"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
