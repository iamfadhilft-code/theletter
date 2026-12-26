/**
 * Resolves a stored image reference into a renderable URL.
 * Admin-managed imagery lives in the private `letter-images` bucket and is
 * served same-origin through /api/media. Submission attachments (private) are
 * previewed by admins through short-lived signed URLs instead.
 */
export function mediaUrl(stored: string | null | undefined): string | null {
  if (!stored) return null;
  const trimmed = stored.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/api/media/")) return trimmed;
  const path = trimmed.replace(/^\/+/, "").replace(/^letter-images\//, "");
  if (!path || path.includes("..")) return null;
  return `/api/media/letter-images/${path}`;
}

const PDF_PREFIX = "pdf:";

/** Returns true when a stored `image_urls` entry represents a magazine PDF. */
export function isPdfRef(value: string | null | undefined): boolean {
  if (!value) return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().startsWith(PDF_PREFIX)) return true;
  const withoutQuery = trimmed.split(/[?#]/)[0] ?? "";
  return withoutQuery.toLowerCase().endsWith(".pdf");
}

/** Validates an external or same-origin PDF URL (blocks javascript:, data:, etc.). */
export function safePdfHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const stripped = raw.trim().replace(/^pdf:/i, "").trim();
  if (!stripped) return null;
  if (stripped.startsWith("/api/media/")) {
    return stripped.includes("..") ? null : stripped;
  }
  if (/^https?:\/\//i.test(stripped)) {
    try {
      const parsed = new URL(stripped);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.toString();
      }
      return null;
    } catch {
      return null;
    }
  }
  const path = stripped.replace(/^\/+/, "").replace(/^letter-images\//, "");
  if (!path || !/^[\w][\w\-./]*$/.test(path) || path.includes("..")) return null;
  return `/api/media/letter-images/${path}`;
}

/** Formats an external URL with the `pdf:` prefix so non-.pdf URLs stay tagged. */
export function encodePdfRef(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      const url = parsed.toString();
      const withoutQuery = url.split(/[?#]/)[0] ?? "";
      return withoutQuery.toLowerCase().endsWith(".pdf") ? url : `${PDF_PREFIX}${url}`;
    } catch {
      return null;
    }
  }
  return trimmed;
}

/** Separates magazine `image_urls` into a single PDF reference and image page paths. */
export function splitMagazineMedia(urls: string[] | null | undefined): {
  pdfRef: string | null;
  imagePaths: string[];
} {
  let pdfRef: string | null = null;
  const imagePaths: string[] = [];
  for (const item of urls ?? []) {
    if (!item || !item.trim()) continue;
    if (isPdfRef(item)) {
      if (!pdfRef) pdfRef = item.trim();
    } else {
      imagePaths.push(item.trim());
    }
  }
  return { pdfRef, imagePaths };
}

/** Returns a short human-readable label for a stored PDF path or URL. */
export function pdfDisplayName(ref: string | null | undefined): string {
  if (!ref) return "";
  const cleaned = ref.trim().replace(/^pdf:/i, "").trim();
  const withoutQuery = cleaned.split(/[?#]/)[0] ?? cleaned;
  const segment = withoutQuery.split("/").pop() || cleaned;
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export const SITE_NAME = "The Letter";
export const CONTACT_EMAIL = "theletter.fas@gmail.com";
