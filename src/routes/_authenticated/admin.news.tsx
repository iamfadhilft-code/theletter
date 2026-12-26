import { createFileRoute } from "@tanstack/react-router";
import { Newspaper } from "lucide-react";
import { PublicationManager } from "@/components/admin/PublicationManager";

export const Route = createFileRoute("/_authenticated/admin/news")({
  head: () => ({ meta: [{ title: "Manage news — The Letter" }] }),
  component: AdminNews,
});

function AdminNews() {
  return (
    <PublicationManager
      publicationType="newspaper"
      heading="News"
      newButtonLabel="New story"
      singularLabel="News story"
      emptyTitle="No news stories yet"
      emptyDescription="Publish the first news dispatch."
      icon={<Newspaper className="size-6" />}
    />
  );
}
