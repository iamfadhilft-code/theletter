import { createFileRoute } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { Newspaper } from "lucide-react";
import { PublicationArchivePage } from "@/components/PublicationArchivePage";

export const Route = createFileRoute("/news")({
  validateSearch: zodValidator(
    z.object({
      q: z.string().trim().max(120).optional(),
      category: z.string().trim().max(80).optional(),
    }),
  ),
  head: () => ({
    meta: [
      { title: "News — The Letter" },
      {
        name: "description",
        content: "Latest news, dispatches, and updates from The Letter.",
      },
      { property: "og:title", content: "News — The Letter" },
      {
        property: "og:description",
        content: "Latest news, dispatches, and updates from The Letter.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NewsPage,
});

function NewsPage() {
  const { q, category } = Route.useSearch();
  return (
    <PublicationArchivePage
      publicationType="newspaper"
      eyebrow="Headlines & dispatches"
      title="News"
      searchPlaceholder="Search news…"
      emptyTitle="No news stories yet"
      emptyDescription="Fresh dispatches are on the way. Check back soon."
      filteredEmptyDescription="Try a different search or browse all news."
      icon={<Newspaper className="size-6" />}
      q={q}
      category={category}
    />
  );
}
