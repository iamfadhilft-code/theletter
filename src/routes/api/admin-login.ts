import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { getSupabasePublicConfig } from "@/integrations/supabase/public-config";

const loginSchema = z.object({
  password: z.string().min(1, "Password is required").max(256),
});

const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attemptsByIp = new Map<string, { count: number; resetAt: number }>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  if (attemptsByIp.size > 1000) {
    for (const [key, value] of attemptsByIp) {
      if (value.resetAt <= now) attemptsByIp.delete(key);
    }
  }
  const entry = attemptsByIp.get(ip);
  if (!entry || entry.resetAt <= now) {
    attemptsByIp.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

function clearRateLimit(ip: string): void {
  attemptsByIp.delete(ip);
}

const DEFAULT_ADMIN_EMAIL = "editor@theletter.site";

export const Route = createFileRoute("/api/admin-login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const ip = getClientIp(request);
        if (isRateLimited(ip)) {
          return Response.json(
            { error: "Too many sign-in attempts. Please wait a few minutes and try again." },
            { status: 429 },
          );
        }

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid request." }, { status: 400 });
        }

        const parsed = loginSchema.safeParse(body);
        if (!parsed.success) {
          return Response.json({ error: "Please enter your password." }, { status: 400 });
        }

        const adminEmail = process.env["ADMIN_EMAIL"]?.trim() || DEFAULT_ADMIN_EMAIL;
        const { url: supabaseUrl, publishableKey: supabaseKey } = getSupabasePublicConfig();

        const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
          global: {
            fetch: createSupabaseFetch(supabaseKey),
          },
          auth: {
            storage: undefined,
            persistSession: false,
            autoRefreshToken: false,
          },
        });

        const { data, error } = await supabase.auth.signInWithPassword({
          email: adminEmail,
          password: parsed.data.password,
        });

        if (error || !data.session) {
          return Response.json({ error: "Incorrect password." }, { status: 401 });
        }

        // Verify the authenticated account holds the editor admin role before returning tokens.
        const authedClient = createClient<Database>(supabaseUrl, supabaseKey, {
          global: {
            fetch: createSupabaseFetch(supabaseKey),
            headers: {
              Authorization: `Bearer ${data.session.access_token}`,
            },
          },
          auth: {
            storage: undefined,
            persistSession: false,
            autoRefreshToken: false,
          },
        });

        const { data: roleRows, error: roleError } = await authedClient
          .from("user_roles")
          .select("role")
          .eq("user_id", data.session.user.id);

        const isAdmin =
          !roleError && (roleRows ?? []).some((row: { role: string }) => row.role === "admin");

        if (!isAdmin) {
          return Response.json(
            { error: "This account does not have editor access." },
            { status: 403 },
          );
        }

        clearRateLimit(ip);

        return Response.json(
          {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
          },
          {
            status: 200,
            headers: {
              "Cache-Control": "no-store",
            },
          },
        );
      },
    },
  },
});
