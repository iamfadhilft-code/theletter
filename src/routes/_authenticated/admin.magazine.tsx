import { createFileRoute } from "@tanstack/react-router";
import { BookOpen } from "lucide-react";
import { PublicationManager } from "@/components/admin/PublicationManager";

export const Route = createFileRoute("/_authenticated/admin/magazine")({
  head: () => ({ meta: [{ title: "Manage magazine — The Letter" }] }),
  component: AdminMagazine,
});

function AdminMagazine() {
  return (
    <PublicationManager
      publicationType="magazine"
      heading="Magazine"
      newButtonLabel="New issue"
      singularLabel="Magazine issue"
      emptyTitle="No magazine issues yet"
      emptyDescription="Create the first magazine edition."
      icon={<BookOpen className="size-6" />}
    />
  );
}
