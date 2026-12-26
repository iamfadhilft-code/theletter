import { createFileRoute } from "@tanstack/react-router";

/**
 * Public media gateway. Private editorial files are returned only when a
 * published or active record references their exact storage path.
 */
export const Route = createFileRoute("/api/media/$")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const splat = params._splat ?? "";
        const [bucket, ...rest] = splat.split("/");
        const path = rest.join("/");

        if (!path || !/^[\w][\w\-./]*$/.test(path) || path.includes("..")) {
          return new Response("Not found", { status: 404 });
        }
        if (bucket !== "letter-images") {
          return new Response("Not found", { status: 404 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const candidates = [
          path,
          `letter-images/${path}`,
          `/letter-images/${path}`,
          `/api/media/letter-images/${path}`,
        ];

        const [blogCover, blogGallery, profilePhoto, winnerPhoto] = await Promise.all([
          supabaseAdmin
            .from("blogs")
            .select("id")
            .eq("status", "published")
            .in("cover_image_url", candidates)
            .limit(1)
            .maybeSingle(),
          supabaseAdmin
            .from("blogs")
            .select("id")
            .eq("status", "published")
            .overlaps("image_urls", candidates)
            .limit(1)
            .maybeSingle(),
          supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("active", true)
            .in("photo_url", candidates)
            .limit(1)
            .maybeSingle(),
          supabaseAdmin
            .from("winners")
            .select("id")
            .eq("active", true)
            .in("photo_url", candidates)
            .limit(1)
            .maybeSingle(),
        ]);

        if (
          blogCover.error ||
          blogGallery.error ||
          profilePhoto.error ||
          winnerPhoto.error ||
          !(blogCover.data || blogGallery.data || profilePhoto.data || winnerPhoto.data)
        ) {
          return new Response("Not found", { status: 404 });
        }

        const { data: image, error } = await supabaseAdmin.storage.from(bucket).download(path);
        if (error || !image) {
          return new Response("Not found", { status: 404 });
        }

        const isPdf = path.toLowerCase().endsWith(".pdf");
        return new Response(image, {
          headers: {
            "Content-Type": isPdf ? "application/pdf" : image.type || "application/octet-stream",
            ...(isPdf ? { "Content-Disposition": "inline" } : {}),
            "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
