import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const submissionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  author_name: z.string().trim().min(1).max(120),
  author_email: z.string().trim().email().max(200),
  description: z.string().trim().max(300),
  content: z.string().trim().min(1).max(200_000),
});

type ImageMime = "image/jpeg" | "image/png" | "image/webp" | "image/gif" | "image/avif";

async function detectImageMime(file: File): Promise<ImageMime | null> {
  const bytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start, end));

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (ascii(0, 8) === "\x89PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a") return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(4, 8) === "ftyp" && ["avif", "avis"].includes(ascii(8, 12))) return "image/avif";
  return null;
}

const extensionForMime: Record<ImageMime, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

function invalidRequest() {
  return Response.json({ error: "Please check your details and image files." }, { status: 400 });
}

export const Route = createFileRoute("/api/submissions")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return invalidRequest();
        }

        const getText = (name: string) => {
          const value = form.get(name);
          return typeof value === "string" ? value : "";
        };
        const parsed = submissionSchema.safeParse({
          title: getText("title"),
          author_name: getText("author_name"),
          author_email: getText("author_email"),
          description: getText("description"),
          content: getText("content"),
        });
        if (!parsed.success) return invalidRequest();

        const rawImages = form.getAll("images");
        if (rawImages.length > MAX_IMAGES || rawImages.some((value) => !(value instanceof File))) {
          return invalidRequest();
        }
        const files = rawImages as File[];
        if (files.some((file) => file.size === 0 || file.size > MAX_IMAGE_BYTES)) {
          return invalidRequest();
        }

        const filesWithTypes: { file: File; mime: ImageMime }[] = [];
        for (const file of files) {
          const mime = await detectImageMime(file);
          if (!mime) return invalidRequest();
          filesWithTypes.push({ file, mime });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const submissionId = crypto.randomUUID();
        const uploadedPaths: string[] = [];

        try {
          for (const { file, mime } of filesWithTypes) {
            const path = `submissions/${submissionId}/${crypto.randomUUID()}.${extensionForMime[mime]}`;
            const { error } = await supabaseAdmin.storage
              .from("submission-files")
              .upload(path, new Uint8Array(await file.arrayBuffer()), {
                contentType: mime,
                upsert: false,
              });
            if (error) throw new Error("upload failed");
            uploadedPaths.push(path);
          }

          const { error } = await supabaseAdmin.from("submissions").insert({
            id: submissionId,
            title: parsed.data.title,
            author_name: parsed.data.author_name,
            author_email: parsed.data.author_email,
            description: parsed.data.description || null,
            content: parsed.data.content,
            image_urls: uploadedPaths,
            status: "pending",
          });
          if (error) throw new Error("submission save failed");

          return Response.json({ ok: true }, { status: 201 });
        } catch {
          if (uploadedPaths.length > 0) {
            try {
              await supabaseAdmin.storage.from("submission-files").remove(uploadedPaths);
            } catch {
              // Keep the public response generic if cleanup also fails.
            }
          }
          return Response.json(
            { error: "Your submission could not be sent. Please try again." },
            { status: 500 },
          );
        }
      },
    },
  },
});