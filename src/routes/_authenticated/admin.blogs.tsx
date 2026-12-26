import { createFileRoute } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { PublicationManager } from "@/components/admin/PublicationManager";

export const Route = createFileRoute("/_authenticated/admin/blogs")({
  head: () => ({ meta: [{ title: "Manage blogs — The Letter" }] }),
  component: AdminBlogs,
});

function AdminBlogs() {
  return (
    <PublicationManager
      publicationType="blog"
      heading="Blogs"
      newButtonLabel="New blog"
      singularLabel="Blog"
      emptyTitle="No blogs yet"
      emptyDescription="Write the first letter."
      icon={<FileText className="size-6" />}
    />
  );
}
