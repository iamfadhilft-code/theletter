import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ImageManager } from "@/components/admin/ImageManager";
import { PdfManager } from "@/components/admin/PdfManager";
import { PrivateStorageImage } from "@/components/admin/PrivateStorageImage";
import { EmptyState } from "@/components/shared";
import { splitMagazineMedia } from "@/lib/media";
import { uniqueSlug, formatDate } from "@/lib/slugify";
import {
  PUBLICATION_META,
  type BlogRow,
  type ContentStatus,
  type ProfileRow,
  type PublicationType,
} from "@/lib/types";
import { Plus, Pencil, Trash2, Loader2, Eye, EyeOff, Star } from "lucide-react";
import { toast } from "sonner";

interface PublicationForm {
  id?: string;
  title: string;
  category: string;
  publication_type: PublicationType;
  short_description: string;
  content: string;
  cover_image_url: string | null;
  image_urls: string[];
  author_id: string | null;
  status: ContentStatus;
  featured: boolean;
  sort_order: number;
}

function emptyForm(publicationType: PublicationType): PublicationForm {
  return {
    title: "",
    category: "",
    publication_type: publicationType,
    short_description: "",
    content: "",
    cover_image_url: null,
    image_urls: [],
    author_id: null,
    status: "draft",
    featured: false,
    sort_order: 0,
  };
}

export function PublicationManager({
  publicationType,
  heading,
  newButtonLabel,
  singularLabel,
  emptyTitle,
  emptyDescription,
  icon,
}: {
  publicationType: PublicationType;
  heading: string;
  newButtonLabel: string;
  singularLabel: string;
  emptyTitle: string;
  emptyDescription: string;
  icon: ReactNode;
}) {
  const queryClient = useQueryClient();
  const { data: items } = useSuspenseQuery({
    queryKey: ["admin", "publications", publicationType],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("blogs")
        .select("*, author:profiles(*)")
        .eq("publication_type", publicationType)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as BlogRow[];
    },
  });
  const { data: profiles } = useSuspenseQuery({
    queryKey: ["admin", "profiles-all"],
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("*").order("full_name");
      if (error) throw error;
      return data as unknown as ProfileRow[];
    },
  });

  const [editing, setEditing] = useState<PublicationForm | null>(null);
  const [open, setOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "publications"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "blogs"] });
    queryClient.invalidateQueries({ queryKey: ["admin", "stats"] });
    queryClient.invalidateQueries({ queryKey: ["blogs"] });
  };

  const save = useMutation({
    mutationFn: async (form: PublicationForm) => {
      if (!form.title.trim()) throw new Error("Title is required");
      const { pdfRef, imagePaths } = splitMagazineMedia(form.image_urls);
      const isMagazineWithMedia =
        form.publication_type === "magazine" && (Boolean(pdfRef) || imagePaths.length > 0);
      if (!form.content.trim() && !isMagazineWithMedia) {
        throw new Error(
          form.publication_type === "magazine"
            ? "Add a PDF, magazine pages, or content text"
            : "Content is required",
        );
      }
      const combinedUrls =
        form.publication_type === "magazine"
          ? [...imagePaths, ...(pdfRef ? [pdfRef] : [])]
          : imagePaths;
      const payload = {
        title: form.title.trim(),
        category: form.category.trim() || null,
        publication_type: form.publication_type,
        short_description: form.short_description.trim() || null,
        content: form.content,
        cover_image_url: form.cover_image_url,
        image_urls: combinedUrls,
        author_id: form.author_id,
        status: form.status,
        featured: form.featured,
        sort_order: form.sort_order,
        ...(form.status === "published"
          ? { published_at: new Date().toISOString() }
          : { published_at: null }),
      };
      if (form.id) {
        const { error } = await supabase.from("blogs").update(payload).eq("id", form.id);
        if (error) throw error;
      } else {
        const slug = await uniqueSlug("blogs", payload.title);
        const { error } = await supabase.from("blogs").insert({ ...payload, slug });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(`${singularLabel} saved`);
      invalidate();
      setOpen(false);
      setEditing(null);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Save failed"),
  });

  const togglePublish = useMutation({
    mutationFn: async (item: BlogRow) => {
      const next: ContentStatus = item.status === "published" ? "draft" : "published";
      const { error } = await supabase
        .from("blogs")
        .update({
          status: next,
          published_at:
            next === "published" ? (item.published_at ?? new Date().toISOString()) : null,
        })
        .eq("id", item.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const toggleFeatured = useMutation({
    mutationFn: async (item: BlogRow) => {
      const { error } = await supabase
        .from("blogs")
        .update({ featured: !item.featured })
        .eq("id", item.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("blogs").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${singularLabel} deleted`);
      setConfirmDeleteId(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed"),
  });

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-2xl text-ink sm:text-3xl">{heading}</h1>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Plus className="size-4" /> {newButtonLabel}
        </button>
      </div>

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState icon={icon} title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <ul className="mt-6 space-y-2">
          {items.map((item) => {
            const confirming = confirmDeleteId === item.id;
            return (
              <li
                key={item.id}
                className="flex items-center gap-4 rounded-2xl border border-border bg-card px-4 py-3"
              >
                <div className="hidden size-12 shrink-0 overflow-hidden rounded-xl bg-secondary sm:block">
                  <PrivateStorageImage
                    bucket="letter-images"
                    path={item.cover_image_url}
                    alt=""
                    className="size-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.category ?? "Uncategorised"} ·{" "}
                    {item.published_at ? formatDate(item.published_at) : "Not published"}
                    {publicationType === "magazine" &&
                      splitMagazineMedia(item.image_urls).pdfRef &&
                      " · PDF Flipbook"}
                  </p>
                </div>
                <span
                  className={
                    item.status === "published"
                      ? "shrink-0 rounded-full bg-primary-soft px-3 py-1 text-[10px] font-bold uppercase text-accent-foreground"
                      : "shrink-0 rounded-full bg-secondary px-3 py-1 text-[10px] font-bold uppercase text-muted-foreground"
                  }
                >
                  {item.status}
                </span>
                <div className="flex shrink-0 items-center gap-1">
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(item.id)}
                        className="rounded-full bg-destructive px-3 py-1.5 text-xs font-semibold text-destructive-foreground disabled:opacity-60"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-full px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-label={item.featured ? "Unfeature" : "Feature"}
                        onClick={() => toggleFeatured.mutate(item)}
                        className={
                          item.featured
                            ? "grid size-9 place-items-center rounded-full text-primary"
                            : "grid size-9 place-items-center rounded-full text-muted-foreground hover:text-primary"
                        }
                      >
                        <Star className="size-4" fill={item.featured ? "currentColor" : "none"} />
                      </button>
                      <button
                        type="button"
                        aria-label={item.status === "published" ? "Unpublish" : "Publish"}
                        onClick={() => togglePublish.mutate(item)}
                        className="grid size-9 place-items-center rounded-full text-muted-foreground hover:text-foreground"
                      >
                        {item.status === "published" ? (
                          <Eye className="size-4" />
                        ) : (
                          <EyeOff className="size-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        aria-label="Edit"
                        onClick={() => {
                          setEditing({
                            id: item.id,
                            title: item.title,
                            category: item.category ?? "",
                            publication_type: item.publication_type ?? publicationType,
                            short_description: item.short_description ?? "",
                            content: item.content,
                            cover_image_url: item.cover_image_url,
                            image_urls: item.image_urls ?? [],
                            author_id: item.author_id,
                            status: item.status,
                            featured: item.featured,
                            sort_order: item.sort_order,
                          });
                          setOpen(true);
                        }}
                        className="grid size-9 place-items-center rounded-full text-muted-foreground hover:text-foreground"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Delete"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="grid size-9 place-items-center rounded-full text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <PublicationDialog
          form={editing}
          defaultType={publicationType}
          singularLabel={singularLabel}
          profiles={profiles}
          saving={save.isPending}
          onClose={() => {
            setOpen(false);
            setEditing(null);
          }}
          onSave={(f) => save.mutate(f)}
        />
      )}
    </div>
  );
}

function PublicationDialog({
  form,
  defaultType,
  singularLabel,
  profiles,
  saving,
  onClose,
  onSave,
}: {
  form: PublicationForm | null;
  defaultType: PublicationType;
  singularLabel: string;
  profiles: ProfileRow[];
  saving: boolean;
  onClose: () => void;
  onSave: (form: PublicationForm) => void;
}) {
  const [f, setF] = useState<PublicationForm>(form ?? emptyForm(defaultType));
  const set = <K extends keyof PublicationForm>(key: K, value: PublicationForm[K]) =>
    setF((prev) => ({ ...prev, [key]: value }));

  const isMagazine = f.publication_type === "magazine";
  const { pdfRef, imagePaths } = splitMagazineMedia(f.image_urls);
  const setPdf = (nextPdf: string | null) =>
    set("image_urls", [...imagePaths, ...(nextPdf ? [nextPdf] : [])]);
  const setImages = (nextImages: string[]) =>
    set("image_urls", [...nextImages, ...(pdfRef ? [pdfRef] : [])]);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-4 backdrop-blur-sm">
      <div className="mx-auto my-6 w-full max-w-2xl rounded-3xl border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl text-ink">
            {form ? `Edit ${singularLabel.toLowerCase()}` : `New ${singularLabel.toLowerCase()}`}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm text-muted-foreground hover:text-foreground"
          >
            Close
          </button>
        </div>

        <div className="mt-6 space-y-5">
          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Title *
            </span>
            <input
              value={f.title}
              onChange={(e) => set("title", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
            />
          </label>

          <div className="grid gap-5 sm:grid-cols-3">
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Section
              </span>
              <select
                value={f.publication_type}
                onChange={(e) => set("publication_type", e.target.value as PublicationType)}
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
              >
                {(Object.keys(PUBLICATION_META) as PublicationType[]).map((type) => (
                  <option key={type} value={type}>
                    {PUBLICATION_META[type].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Category
              </span>
              <input
                value={f.category}
                onChange={(e) => set("category", e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </label>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Author
              </span>
              <select
                value={f.author_id ?? ""}
                onChange={(e) => set("author_id", e.target.value || null)}
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
              >
                <option value="">No author</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Short description
            </span>
            <input
              value={f.short_description}
              onChange={(e) => set("short_description", e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
            />
          </label>

          {isMagazine && <PdfManager value={pdfRef} onChange={setPdf} />}

          <label className="block">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {isMagazine
                ? "Editorial note (optional if PDF/pages added)"
                : "Content * (HTML or plain paragraphs)"}
            </span>
            <textarea
              rows={isMagazine ? 7 : 12}
              value={f.content}
              onChange={(e) => set("content", e.target.value)}
              className="mt-1.5 w-full resize-y rounded-xl border border-input bg-background px-3 py-2.5 font-mono text-xs leading-relaxed outline-none focus:border-primary"
            />
          </label>

          <ImageManager
            label="Cover image"
            paths={f.cover_image_url ? [f.cover_image_url] : []}
            onChange={(paths) => set("cover_image_url", paths[0] ?? null)}
          />

          <ImageManager
            label={
              isMagazine
                ? "Magazine page images (also flips like a book if no PDF)"
                : "Additional images"
            }
            multiple
            paths={imagePaths}
            onChange={setImages}
          />

          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Status
              </span>
              <select
                value={f.status}
                onChange={(e) => set("status", e.target.value as ContentStatus)}
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Display order
              </span>
              <input
                type="number"
                value={f.sort_order}
                onChange={(e) => set("sort_order", Number(e.target.value) || 0)}
                className="mt-1.5 w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-primary"
              />
            </label>
          </div>

          <label className="flex items-center gap-3">
            <input
              type="checkbox"
              checked={f.featured}
              onChange={(e) => set("featured", e.target.checked)}
              className="size-4 accent-[var(--primary)]"
            />
            <span className="text-sm font-semibold text-ink">Featured on home page</span>
          </label>
        </div>

        <div className="mt-8 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onSave(f)}
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {saving && <Loader2 className="size-4 animate-spin" />}
            Save {singularLabel.toLowerCase()}
          </button>
        </div>
      </div>
    </div>
  );
}
