import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { encodePdfRef, pdfDisplayName, safePdfHref } from "@/lib/media";
import { ExternalLink, FileText, Link2, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";

const MAX_PDF_BYTES = 25 * 1024 * 1024;

/**
 * Uploads a Magazine PDF to the `letter-images` bucket (`magazines/*.pdf`)
 * or attaches a validated external `http(s)` PDF URL.
 */
export function PdfManager({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (next: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [signedPreviewUrl, setSignedPreviewUrl] = useState<string | null>(null);
  const [storageHint, setStorageHint] = useState<string | null>(null);

  const isExternal = Boolean(value && /^(pdf:)?https?:\/\//i.test(value.trim()));
  const externalPreview = isExternal ? safePdfHref(value) : null;

  useEffect(() => {
    if (!value || isExternal) {
      setSignedPreviewUrl(null);
      return;
    }
    let active = true;
    const path = value
      .replace(/^pdf:/i, "")
      .replace(/^\/+/, "")
      .replace(/^letter-images\//, "");
    supabase.storage
      .from("letter-images")
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (active) setSignedPreviewUrl(data?.signedUrl ?? null);
      });
    return () => {
      active = false;
    };
  }, [value, isExternal]);

  const handleFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setStorageHint(null);

    const looksPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!looksPdf) {
      toast.error("Please select a valid PDF file (.pdf)");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      toast.error("PDF must be 25MB or smaller");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setUploading(true);
    try {
      const path = `magazines/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`;
      const { error } = await supabase.storage.from("letter-images").upload(path, file, {
        contentType: "application/pdf",
        upsert: false,
      });
      if (error) {
        const msg = error.message || "Upload failed";
        if (/mime|type|not supported|allowed/i.test(msg)) {
          setStorageHint(
            "Your Supabase 'letter-images' bucket may currently restrict uploads to images only. Allow 'application/pdf' in Supabase Storage settings, or paste a direct PDF URL below.",
          );
        }
        toast.error(`PDF upload failed: ${msg}`);
        return;
      }
      onChange(path);
      toast.success("Magazine PDF uploaded");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const applyUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    if (!/^https?:\/\//i.test(trimmed)) {
      toast.error("Enter a valid https:// or http:// PDF URL");
      return;
    }
    const encoded = encodePdfRef(trimmed);
    if (!encoded) {
      toast.error("Invalid PDF URL");
      return;
    }
    onChange(encoded);
    setUrlInput("");
    setStorageHint(null);
    toast.success("PDF link attached");
  };

  const previewHref = externalPreview ?? signedPreviewUrl;

  return (
    <div className="rounded-2xl border border-border bg-background/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            Magazine PDF (3D Flipbook Reader)
          </span>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Upload a PDF (up to 25MB) or paste a direct PDF link to show it with book page-turn animations.
          </p>
        </div>
      </div>

      {value ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary-soft/50 px-3.5 py-2.5">
          <div className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/20 text-primary">
            <FileText className="size-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-ink">{pdfDisplayName(value)}</p>
            <p className="text-[11px] text-muted-foreground">
              {isExternal ? "External PDF link" : "Stored in Supabase letter-images"}
            </p>
          </div>
          {previewHref && (
            <a
              href={previewHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary hover:text-primary"
            >
              <ExternalLink className="size-3.5" />
              Open
            </a>
          )}
          <button
            type="button"
            aria-label="Remove PDF"
            onClick={() => {
              onChange(null);
              setStorageHint(null);
            }}
            className="grid size-8 place-items-center rounded-full border border-border bg-card text-muted-foreground hover:border-destructive/50 hover:text-destructive"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-primary/40 bg-primary-soft/30 px-4 py-2.5 text-xs font-semibold text-primary hover:border-primary hover:bg-primary-soft/50">
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              {uploading ? "Uploading PDF…" : "Upload PDF"}
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                disabled={uploading}
                onChange={(e) => handleFile(e.target.files)}
              />
            </label>
            <span className="text-xs text-muted-foreground">or paste a direct PDF URL</span>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    applyUrl();
                  }
                }}
                placeholder="https://example.com/magazine-issue.pdf"
                className="w-full rounded-xl border border-input bg-background py-2 pl-9 pr-3 text-xs outline-none focus:border-primary"
              />
            </div>
            <button
              type="button"
              onClick={applyUrl}
              className="rounded-xl border border-border bg-secondary px-4 py-2 text-xs font-semibold text-foreground hover:border-primary hover:text-primary"
            >
              Attach link
            </button>
          </div>
        </div>
      )}

      {storageHint && (
        <p className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
          {storageHint}
        </p>
      )}
    </div>
  );
}
