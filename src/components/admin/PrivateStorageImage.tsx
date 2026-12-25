import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type PrivateBucket = "letter-images" | "submission-files";

export function PrivateStorageImage({
  bucket,
  path,
  alt,
  className,
}: {
  bucket: PrivateBucket;
  path: string | null | undefined;
  alt: string;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!path) {
      setSrc(null);
      return () => {
        active = false;
      };
    }

    if (/^https?:\/\//i.test(path)) {
      setSrc(path);
      return () => {
        active = false;
      };
    }

    const storagePath = path.replace(/^\/+/, "").replace(new RegExp(`^${bucket}/`), "");
    if (!storagePath || storagePath.includes("..")) {
      setSrc(null);
      return () => {
        active = false;
      };
    }

    setSrc(null);
    void supabase.storage
      .from(bucket)
      .createSignedUrl(storagePath, 600)
      .then(({ data, error }) => {
        if (active) setSrc(error ? null : data.signedUrl);
      })
      .catch(() => {
        if (active) setSrc(null);
      });

    return () => {
      active = false;
    };
  }, [bucket, path]);

  return src ? <img src={src} alt={alt} className={className} /> : null;
}