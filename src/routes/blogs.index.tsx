import { createFileRoute } from "@tanstack/react-router";
import { zodValidator } from "@tanstack/zod-adapter";
import { z } from "zod";
import { FileText } from "lucide-react";
import { PublicationArchivePage } from "@/components/PublicationArchivePage";

export const Route = createFileRoute("/blogs/")({
  validateSearch: zodValidator(
    z.object({
      q: z.string().trim().max(120).optional(),
      category: z.string().trim().max(80).optional(),
    }),
  ),
  head: () => ({
    meta: [
      { title: "Blogs — The Letter" },
      {
        name: "description",
        content: "Every letter we've sent. Stories, essays and notes from The Letter.",
      },
      { property: "og:title", content: "Blogs — The Letter" },
      {
        property: "og:description",
        content: "Every letter we've sent. Stories, essays and notes from The Letter.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BlogsPage,
});

function BlogsPage() {
  const { q, category } = Route.useSearch();
  return (
    <PublicationArchivePage
      publicationType="blog"
      eyebrow="The archive"
      title="Blogs"
      searchPlaceholder="Search letters…"
      emptyTitle="No letters yet"
      emptyDescription="The first letter is on its way."
      filteredEmptyDescription="Try a different search or browse all letters."
      icon={<FileText className="size-6" />}
      q={q}
      category={category}
    />
  );
}
