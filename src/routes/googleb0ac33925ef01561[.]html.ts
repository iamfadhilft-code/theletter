import { createFileRoute } from "@tanstack/react-router";

const VERIFICATION_CONTENT = "google-site-verification: googleb0ac33925ef01561.html";

export const Route = createFileRoute("/googleb0ac33925ef01561.html")({
  server: {
    handlers: {
      GET: async () =>
        new Response(VERIFICATION_CONTENT, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        }),
    },
  },
});
