import { createFileRoute } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { BookOpen } from "lucide-react";
import { PublicationArchivePage } from "@/components/PublicationArchivePage";

export const Route = createFileRoute("/magazine")({
  validateSearch: zodValidator(
    z.object({
      q: z.string().trim().max(120).optional(),
      category: z.string().trim().max(80).optional(),
    }),
  ),
  head: () => ({
    meta: [
      { title: "Magazine — The Letter" },
      {
        name: "description",
        content: "Long-form issues, features, and curated editions from The Letter Magazine.",
      },
      { property: "og:title", content: "Magazine — The Letter" },
      {
        property: "og:description",
        content: "Long-form issues, features, and curated editions from The Letter Magazine.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: MagazinePage,
});

function MagazinePage() {
  const { q, category } = Route.useSearch();
  return (
    <PublicationArchivePage
      publicationType="magazine"
      eyebrow="Curated editions"
      title="Magazine"
      searchPlaceholder="Search magazine…"
      emptyTitle="No magazine issues yet"
      emptyDescription="Our first magazine edition is being crafted."
      filteredEmptyDescription="Try a different search or browse all editions."
      icon={<BookOpen className="size-6" />}
      q={q}
      category={category}
    />
  );
}
