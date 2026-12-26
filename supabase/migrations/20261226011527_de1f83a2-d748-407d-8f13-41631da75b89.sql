ALTER TABLE public.blogs
  ADD COLUMN publication_type text NOT NULL DEFAULT 'blog';

ALTER TABLE public.blogs
  ADD CONSTRAINT blogs_publication_type_check
  CHECK (publication_type IN ('blog', 'newspaper', 'magazine'));

CREATE INDEX blogs_publication_type_status_published_idx
  ON public.blogs (publication_type, status, published_at DESC);