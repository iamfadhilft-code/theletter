import { createFileRoute } from "@tanstack/react-router";
import { getSupabasePublicConfig } from "@/integrations/supabase/public-config";

// Public sitemap: an unauthenticated Data API read of published/active rows,
// using the publishable key (sent as `apikey`, never admin credentials).

type Row = { [k: string]: unknown };

async function readRows(table: string, filter: string, columns: string): Promise<Row[]> {
  const { publishableKey: key, url: base } = getSupabasePublicConfig();
  if (!key || !base) return [];
  const res = await fetch(
    `${base.replace(/\/+$/, "")}/rest/v1/${table}?select=${columns}&${filter}&limit=5000`,
    { headers: { apikey: key } },
  );
  if (!res.ok) return [];
  return (await res.json()) as Row[];
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function str(row: Row, key: string): string {
  return typeof row[key] === "string" ? (row[key] as string) : "";
}

function lastmod(row: Row): string {
  return escapeXml(str(row, "updated_at") || str(row, "created_at"));
}

function sitemapEntry(url: string, row?: Row): string {
  const modified = row ? lastmod(row) : "";
  const lastmodTag = modified ? `<lastmod>${modified}</lastmod>` : "";
  return `  <url><loc>${escapeXml(url)}</loc>${lastmodTag}</url>`;
}

async function buildSitemap(origin: string): Promise<string> {
  const staticPaths = ["", "/blogs", "/news", "/magazine", "/profiles", "/thought", "/winners"];
  const urls: string[] = staticPaths.map((path) => sitemapEntry(`${origin}${path}`));

  const [blogs, profiles] = await Promise.all([
    readRows("blogs", "status=eq.published", "slug,updated_at,created_at"),
    readRows("profiles", "active=eq.true", "id,updated_at,created_at"),
  ]);

  for (const b of blogs) {
    const slug = str(b, "slug");
    if (slug) urls.push(sitemapEntry(`${origin}/blogs/${encodeURIComponent(slug)}`, b));
  }
  for (const p of profiles) {
    const id = str(p, "id");
    if (id) urls.push(sitemapEntry(`${origin}/profiles/${encodeURIComponent(id)}`, p));
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const reqUrl = new URL(request.url);
        const forwardedHost =
          reqUrl.hostname === "localhost" ? request.headers.get("x-forwarded-host") : null;
        const origin = forwardedHost ? `https://${forwardedHost}` : reqUrl.origin;
        const xml = await buildSitemap(origin);
        return new Response(xml, {
          headers: { "Content-Type": "application/xml; charset=utf-8" },
        });
      },
    },
  },
});
