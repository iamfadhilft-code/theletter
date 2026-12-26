import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { safePdfHref } from "@/lib/media";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Loader2,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

type FlipDirection = "next" | "prev";

interface SpreadAnim {
  dir: FlipDirection;
  fromSpread: number;
  toSpread: number;
}

interface SingleAnim {
  dir: FlipDirection;
  fromPage: number;
  toPage: number;
}

interface MagazineFlipbookProps {
  title: string;
  pdfUrl?: string | null;
  pageImageUrls?: string[];
}

const SPREAD_FLIP_MS = 680;
const SINGLE_FLIP_MS = 560;

/**
 * Interactive 3D book flipbook reader.
 * Supports PDF documents (lazy-rendered via pdfjs-dist in the browser only)
 * and multi-image magazine pages with GPU-accelerated CSS rotateY animations.
 */
export function MagazineFlipbook({
  title,
  pdfUrl = null,
  pageImageUrls = [],
}: MagazineFlipbookProps) {
  const safePdf = useMemo(() => safePdfHref(pdfUrl), [pdfUrl]);
  const isPdfMode = Boolean(safePdf);

  const containerRef = useRef<HTMLDivElement>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<{ destroy: () => Promise<void> } | null>(null);
  const renderQueueRef = useRef<Set<number>>(new Set());
  const objectUrlsRef = useRef<string[]>([]);
  const flipTimerRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const [isMobile, setIsMobile] = useState(false);
  const [totalPages, setTotalPages] = useState(isPdfMode ? 0 : pageImageUrls.length);
  const [aspectRatio, setAspectRatio] = useState(0.707); // A4 portrait default
  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [loadingDoc, setLoadingDoc] = useState(isPdfMode);
  const [loadProgress, setLoadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Desktop uses spreads (0 = front cover, 1.. = two-page spreads, last if even = back cover)
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [spreadAnim, setSpreadAnim] = useState<SpreadAnim | null>(null);

  // Mobile uses 1-based page index
  const [singlePage, setSinglePage] = useState(1);
  const [singleAnim, setSingleAnim] = useState<SingleAnim | null>(null);

  const [zoom, setZoom] = useState(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);

  const totalSpreads = useMemo(() => {
    if (totalPages <= 1) return totalPages;
    return Math.floor(totalPages / 2) + 1;
  }, [totalPages]);

  const getSpreadPages = useCallback(
    (s: number): { left: number | null; right: number | null } => {
      if (totalPages <= 0) return { left: null, right: null };
      if (s === 0) return { left: null, right: 1 };
      const left = 2 * s;
      const right = left + 1;
      return {
        left: left <= totalPages ? left : null,
        right: right <= totalPages ? right : null,
      };
    },
    [totalPages],
  );

  // Responsive viewport detection
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Track native fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Clear timers & object URLs on unmount
  useEffect(() => {
    return () => {
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
      for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
      objectUrlsRef.current = [];
      void loadingTaskRef.current?.destroy().catch(() => {});
      loadingTaskRef.current = null;
      pdfDocRef.current = null;
    };
  }, []);

  // Render a single PDF page to a high-DPI JPEG blob URL
  const renderPdfPage = useCallback(async (pageNum: number) => {
    const doc = pdfDocRef.current;
    if (!doc || pageNum < 1 || pageNum > doc.numPages) return;
    if (renderQueueRef.current.has(pageNum)) return;
    renderQueueRef.current.add(pageNum);

    try {
      const page = await doc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = Math.min(1180, Math.max(760, window.innerWidth * 0.65));
      const dpr = Math.min(window.devicePixelRatio || 1.5, 2);
      const scale = Math.min(2.4, (targetWidth / baseViewport.width) * Math.max(1, dpr * 0.8));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvas, canvasContext: ctx, viewport }).promise;

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9),
      );
      if (!blob || !pdfDocRef.current) return;
      const url = URL.createObjectURL(blob);
      objectUrlsRef.current.push(url);
      setRenderedPages((prev) => (prev[pageNum] ? prev : { ...prev, [pageNum]: url }));
    } catch {
      // Leave slot blank if individual page fails; user still has direct PDF button.
    } finally {
      renderQueueRef.current.delete(pageNum);
    }
  }, []);

  // Load PDF document in browser only
  useEffect(() => {
    if (!isPdfMode || !safePdf) {
      setTotalPages(pageImageUrls.length);
      setLoadingDoc(false);
      setErrorMsg(null);
      return;
    }

    let cancelled = false;
    setLoadingDoc(true);
    setErrorMsg(null);
    setLoadProgress(0);
    setRenderedPages({});
    setSpreadIndex(0);
    setSinglePage(1);
    renderQueueRef.current.clear();

    for (const u of objectUrlsRef.current) URL.revokeObjectURL(u);
    objectUrlsRef.current = [];
    void loadingTaskRef.current?.destroy().catch(() => {});
    loadingTaskRef.current = null;
    pdfDocRef.current = null;

    (async () => {
      try {
        const [pdfjsLib, workerMod] = await Promise.all([
          import("pdfjs-dist"),
          import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
        ]);
        pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;

        const loadingTask = pdfjsLib.getDocument({
          url: safePdf,
          withCredentials: false,
        });
        loadingTaskRef.current = loadingTask;

        loadingTask.onProgress = (progress: { loaded: number; total?: number }) => {
          if (cancelled) return;
          if (progress.total && progress.total > 0) {
            setLoadProgress(Math.min(99, Math.round((progress.loaded / progress.total) * 100)));
          }
        };

        const doc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy().catch(() => {});
          return;
        }

        pdfDocRef.current = doc;
        setTotalPages(doc.numPages);

        // Measure page 1 aspect ratio for accurate book proportions
        const firstPage = await doc.getPage(1);
        const vp = firstPage.getViewport({ scale: 1 });
        if (!cancelled && vp.width > 0 && vp.height > 0) {
          const ratio = vp.width / vp.height;
          setAspectRatio(Math.min(1.55, Math.max(0.55, ratio)));
        }

        if (!cancelled) {
          setLoadingDoc(false);
          setLoadProgress(100);
          // Render opening cover + next spread immediately
          for (let p = 1; p <= Math.min(4, doc.numPages); p++) {
            void renderPdfPage(p);
          }
        }
      } catch (err) {
        if (cancelled) return;
        const rawMsg = err instanceof Error ? err.message : "Could not open PDF.";
        const hint = /cors|network|fetch|failed|status/i.test(rawMsg)
          ? "This PDF could not be rendered inline (the server may block cross-origin previews or storage access may not be configured)."
          : "Unable to render this PDF in the flipbook viewer.";
        setErrorMsg(hint);
        setLoadingDoc(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isPdfMode, safePdf, pageImageUrls.length, renderPdfPage]);

  // Measure first image aspect ratio for image-mode magazines
  useEffect(() => {
    const firstImg = pageImageUrls[0];
    if (isPdfMode || !firstImg) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setAspectRatio(Math.min(1.55, Math.max(0.55, img.naturalWidth / img.naturalHeight)));
      }
    };
    img.src = firstImg;
  }, [isPdfMode, pageImageUrls]);

  // Lazy-prefetch neighboring pages whenever the visible spread/page changes
  useEffect(() => {
    if (!isPdfMode || totalPages <= 0 || loadingDoc) return;
    const center = isMobile ? singlePage : Math.max(1, spreadIndex * 2);
    const start = Math.max(1, center - 3);
    const end = Math.min(totalPages, center + 5);
    for (let p = start; p <= end; p++) {
      if (!renderedPages[p]) void renderPdfPage(p);
    }
  }, [isPdfMode, totalPages, loadingDoc, isMobile, singlePage, spreadIndex, renderedPages, renderPdfPage]);

  const getPageSrc = useCallback(
    (pageNum: number | null): string | null => {
      if (!pageNum || pageNum < 1 || pageNum > totalPages) return null;
      if (isPdfMode) return renderedPages[pageNum] ?? null;
      return pageImageUrls[pageNum - 1] ?? null;
    },
    [isPdfMode, pageImageUrls, renderedPages, totalPages],
  );

  const canGoPrev = isMobile ? singlePage > 1 : spreadIndex > 0;
  const canGoNext = isMobile ? singlePage < totalPages : spreadIndex < totalSpreads - 1;
  const isAnimating = Boolean(spreadAnim || singleAnim);

  const goNext = useCallback(() => {
    if (totalPages <= 1 || isAnimating) return;
    if (isMobile) {
      if (singlePage >= totalPages) return;
      const to = singlePage + 1;
      setSingleAnim({ dir: "next", fromPage: singlePage, toPage: to });
      flipTimerRef.current = window.setTimeout(() => {
        setSinglePage(to);
        setSingleAnim(null);
      }, SINGLE_FLIP_MS);
    } else {
      if (spreadIndex >= totalSpreads - 1) return;
      const to = spreadIndex + 1;
      setSpreadAnim({ dir: "next", fromSpread: spreadIndex, toSpread: to });
      flipTimerRef.current = window.setTimeout(() => {
        setSpreadIndex(to);
        setSpreadAnim(null);
      }, SPREAD_FLIP_MS);
    }
  }, [totalPages, isAnimating, isMobile, singlePage, spreadIndex, totalSpreads]);

  const goPrev = useCallback(() => {
    if (totalPages <= 1 || isAnimating) return;
    if (isMobile) {
      if (singlePage <= 1) return;
      const to = singlePage - 1;
      setSingleAnim({ dir: "prev", fromPage: singlePage, toPage: to });
      flipTimerRef.current = window.setTimeout(() => {
        setSinglePage(to);
        setSingleAnim(null);
      }, SINGLE_FLIP_MS);
    } else {
      if (spreadIndex <= 0) return;
      const to = spreadIndex - 1;
      setSpreadAnim({ dir: "prev", fromSpread: spreadIndex, toSpread: to });
      flipTimerRef.current = window.setTimeout(() => {
        setSpreadIndex(to);
        setSpreadAnim(null);
      }, SPREAD_FLIP_MS);
    }
  }, [totalPages, isAnimating, isMobile, singlePage, spreadIndex]);

  const jumpToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, Math.min(totalPages, pageNum));
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
      setSpreadAnim(null);
      setSingleAnim(null);
      setSinglePage(clamped);
      setSpreadIndex(Math.floor(clamped / 2));
    },
    [totalPages],
  );

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "Escape" && fallbackFullscreen) {
        setFallbackFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goNext, goPrev, fallbackFullscreen]);

  const toggleFullscreen = async () => {
    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    const el = containerRef.current;
    if (el?.requestFullscreen) {
      try {
        await el.requestFullscreen();
        return;
      } catch {
        // Iframe may deny fullscreen; use clean viewport overlay fallback.
      }
    }
    setFallbackFullscreen(true);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null || zoom > 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
    const delta = endX - touchStartXRef.current;
    touchStartXRef.current = null;
    if (Math.abs(delta) > 48) {
      if (delta < 0) goNext();
      else goPrev();
    }
  };

  const renderPageSurface = (pageNum: number | null, side: "left" | "right" | "single") => {
    if (!pageNum) return <div className="size-full bg-transparent" />;
    const src = getPageSrc(pageNum);
    return (
      <div className="relative size-full select-none overflow-hidden bg-[#f6f4ef]">
        {src ? (
          <img
            src={src}
            alt={`${title} — page ${pageNum}`}
            draggable={false}
            className="size-full object-contain"
          />
        ) : (
          <div className="flex size-full flex-col items-center justify-center gap-2 bg-[#1e2638] text-muted-foreground">
            <Loader2 className="size-5 animate-spin text-primary" />
            <span className="text-[11px] font-medium">Page {pageNum}</span>
          </div>
        )}
        {side === "left" && (
          <div className="flipbook-shadow-left pointer-events-none absolute inset-0" />
        )}
        {side === "right" && (
          <div className="flipbook-shadow-right pointer-events-none absolute inset-0" />
        )}
      </div>
    );
  };

  // Current visible label
  const activeSpread = getSpreadPages(spreadIndex);
  const pageLabel = isMobile
    ? `Page ${singlePage} of ${totalPages}`
    : activeSpread.left && activeSpread.right
      ? `Pages ${activeSpread.left}–${activeSpread.right} of ${totalPages}`
      : `Page ${activeSpread.right ?? activeSpread.left ?? 1} of ${totalPages}`;

  // Effective spread geometry during animation so book smoothly glides open/closed
  const displaySpreadIndex = spreadAnim ? spreadAnim.toSpread : spreadIndex;
  const displayPages = getSpreadPages(displaySpreadIndex);
  const bookTranslateClass =
    displayPages.left === null && displayPages.right !== null
      ? "-translate-x-1/4"
      : displayPages.left !== null && displayPages.right === null
        ? "translate-x-1/4"
        : "translate-x-0";

  // Underlay pages during desktop 3D flip
  const baseLeft = spreadAnim
    ? spreadAnim.dir === "next"
      ? getSpreadPages(spreadAnim.fromSpread).left
      : getSpreadPages(spreadAnim.toSpread).left
    : activeSpread.left;
  const baseRight = spreadAnim
    ? spreadAnim.dir === "next"
      ? getSpreadPages(spreadAnim.toSpread).right
      : getSpreadPages(spreadAnim.fromSpread).right
    : activeSpread.right;

  const leafFrontPage = spreadAnim
    ? spreadAnim.dir === "next"
      ? getSpreadPages(spreadAnim.fromSpread).right
      : getSpreadPages(spreadAnim.fromSpread).left
    : null;
  const leafBackPage = spreadAnim
    ? spreadAnim.dir === "next"
      ? getSpreadPages(spreadAnim.toSpread).left
      : getSpreadPages(spreadAnim.toSpread).right
    : null;

  const expanded = isFullscreen || fallbackFullscreen;

  if (!isPdfMode && pageImageUrls.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className={
        expanded
          ? "fixed inset-0 z-50 flex flex-col bg-[#0b101b] p-3 sm:p-5"
          : "card-shadow overflow-hidden rounded-3xl border border-border bg-[#0f1625]"
      }
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-card/80 px-4 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
            <BookOpen className="size-4" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-bold uppercase tracking-wider text-ink">
              {title}
            </p>
            {totalPages > 0 && !loadingDoc && !errorMsg && (
              <p className="text-[11px] text-muted-foreground">{pageLabel}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {!loadingDoc && !errorMsg && totalPages > 0 && (
            <>
              <button
                type="button"
                aria-label="Zoom out"
                disabled={zoom <= 1}
                onClick={() => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))))}
                className="grid size-8 place-items-center rounded-full border border-border bg-background/60 text-foreground transition hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                disabled={zoom >= 1.7}
                onClick={() => setZoom((z) => Math.min(1.7, Number((z + 0.35).toFixed(2))))}
                className="grid size-8 place-items-center rounded-full border border-border bg-background/60 text-foreground transition hover:border-primary hover:text-primary disabled:opacity-40"
              >
                <ZoomIn className="size-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            aria-label={expanded ? "Exit fullscreen" : "Fullscreen"}
            onClick={toggleFullscreen}
            className="grid size-8 place-items-center rounded-full border border-border bg-background/60 text-foreground transition hover:border-primary hover:text-primary"
          >
            {expanded ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
          </button>
          {safePdf && (
            <a
              href={safePdf}
              target="_blank"
              rel="noopener noreferrer"
              download
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
            >
              <Download className="size-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </a>
          )}
        </div>
      </div>

      {/* Stage */}
      <div
        className={
          expanded
            ? "relative flex flex-1 items-center justify-center overflow-auto bg-[radial-gradient(circle_at_center,_rgba(255,101,10,0.08),_transparent_62%)] p-4 sm:p-8"
            : "relative flex min-h-[420px] items-center justify-center overflow-auto bg-[radial-gradient(circle_at_center,_rgba(255,101,10,0.08),_transparent_62%)] px-3 py-6 sm:min-h-[540px] sm:px-10 sm:py-10"
        }
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {loadingDoc ? (
          <div className="flex flex-col items-center gap-3 py-16 text-center">
            <Loader2 className="size-8 animate-spin text-primary" />
            <p className="text-sm font-semibold text-ink">Opening magazine…</p>
            <div className="h-1.5 w-48 overflow-hidden rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${Math.max(12, loadProgress)}%` }}
              />
            </div>
            {loadProgress > 0 && (
              <p className="text-xs text-muted-foreground">{loadProgress}%</p>
            )}
          </div>
        ) : errorMsg ? (
          <div className="mx-auto max-w-md rounded-2xl border border-border bg-card p-6 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary">
              <BookOpen className="size-6" />
            </div>
            <h3 className="font-display mt-4 text-lg text-ink">Inline preview unavailable</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{errorMsg}</p>
            {safePdf && (
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <a
                  href={safePdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  <ExternalLink className="size-3.5" />
                  Open PDF
                </a>
                <a
                  href={safePdf}
                  download
                  className="inline-flex items-center gap-2 rounded-full border border-border px-5 py-2 text-xs font-semibold text-foreground hover:border-primary hover:text-primary"
                >
                  <Download className="size-3.5" />
                  Download
                </a>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Desktop side arrows */}
            <button
              type="button"
              aria-label="Previous page"
              disabled={!canGoPrev || isAnimating}
              onClick={goPrev}
              className="absolute left-3 top-1/2 z-40 hidden -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-[#0f1625]/85 text-white shadow-lg backdrop-blur transition hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-25 md:grid md:size-11"
            >
              <ChevronLeft className="size-5" />
            </button>

            <button
              type="button"
              aria-label="Next page"
              disabled={!canGoNext || isAnimating}
              onClick={goNext}
              className="absolute right-3 top-1/2 z-40 hidden -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-[#0f1625]/85 text-white shadow-lg backdrop-blur transition hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-25 md:grid md:size-11"
            >
              <ChevronRight className="size-5" />
            </button>

            {/* Book wrapper */}
            <div
              className="flipbook-stage flex w-full items-center justify-center transition-transform duration-300"
              style={{ transform: zoom > 1 ? `scale(${zoom})` : undefined, transformOrigin: "top center" }}
            >
              {isMobile ? (
                /* Mobile single-page book */
                <div
                  className="relative w-full max-w-[380px] overflow-visible rounded-lg shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8)]"
                  style={{ aspectRatio: `${aspectRatio}` }}
                >
                  {/* Base page */}
                  <div className="absolute inset-0 overflow-hidden rounded-lg border border-white/10">
                    {renderPageSurface(
                      singleAnim
                        ? singleAnim.dir === "next"
                          ? singleAnim.toPage
                          : singleAnim.fromPage
                        : singlePage,
                      "single",
                    )}
                  </div>

                  {/* Animated page leaf */}
                  {singleAnim && (
                    <div
                      key={`${singleAnim.dir}-${singleAnim.fromPage}-${singleAnim.toPage}`}
                      className={`flipbook-leaf-single ${
                        singleAnim.dir === "next" ? "flipbook-single-next" : "flipbook-single-prev"
                      }`}
                    >
                      <div className="flipbook-face rounded-lg border border-white/10">
                        {renderPageSurface(
                          singleAnim.dir === "next" ? singleAnim.fromPage : singleAnim.toPage,
                          "single",
                        )}
                        <div className="flipbook-turn-sheen-front pointer-events-none absolute inset-0" />
                      </div>
                      <div className="flipbook-face flipbook-face-back rounded-lg bg-[#e9e4da]" />
                    </div>
                  )}

                  {/* Clickable left / right zones */}
                  {canGoPrev && (
                    <button
                      type="button"
                      aria-label="Previous page"
                      onClick={goPrev}
                      className="absolute inset-y-0 left-0 z-20 w-1/3 cursor-w-resize bg-transparent"
                    />
                  )}
                  {canGoNext && (
                    <button
                      type="button"
                      aria-label="Next page"
                      onClick={goNext}
                      className="absolute inset-y-0 right-0 z-20 w-2/3 cursor-e-resize bg-transparent"
                    />
                  )}
                </div>
              ) : (
                /* Desktop two-page spread book */
                <div
                  className={`flipbook-book relative w-full ${expanded ? "max-w-[1160px]" : "max-w-[880px]"} ${bookTranslateClass}`}
                  style={{ aspectRatio: `${aspectRatio * 2}` }}
                >
                  {/* Left half underlay */}
                  <div
                    className={`absolute inset-y-0 left-0 w-1/2 overflow-hidden rounded-l-md ${
                      baseLeft ? "border border-r-0 border-white/10 shadow-[-18px_24px_48px_-14px_rgba(0,0,0,0.75)]" : ""
                    }`}
                  >
                    {renderPageSurface(baseLeft, "left")}
                    {baseLeft && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 w-2 bg-gradient-to-r from-black/15 to-transparent"
                      />
                    )}
                  </div>

                  {/* Right half underlay */}
                  <div
                    className={`absolute inset-y-0 right-0 w-1/2 overflow-hidden rounded-r-md ${
                      baseRight ? "border border-l-0 border-white/10 shadow-[18px_24px_48px_-14px_rgba(0,0,0,0.75)]" : ""
                    }`}
                  >
                    {renderPageSurface(baseRight, "right")}
                    {baseRight && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 right-0 w-2 bg-gradient-to-l from-black/15 to-transparent"
                      />
                    )}
                  </div>

                  {/* Center spine seam */}
                  {displayPages.left && displayPages.right && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-1/2 z-20 w-px -translate-x-1/2 bg-black/35"
                    />
                  )}

                  {/* 3D Turning Leaf */}
                  {spreadAnim && (
                    <div
                      key={`${spreadAnim.dir}-${spreadAnim.fromSpread}-${spreadAnim.toSpread}`}
                      className={`flipbook-leaf ${
                        spreadAnim.dir === "next" ? "flipbook-leaf-next" : "flipbook-leaf-prev"
                      }`}
                    >
                      <div
                        className={`flipbook-face ${
                          spreadAnim.dir === "next" ? "rounded-r-md" : "rounded-l-md"
                        }`}
                      >
                        {renderPageSurface(
                          leafFrontPage,
                          spreadAnim.dir === "next" ? "right" : "left",
                        )}
                        <div className="flipbook-turn-sheen-front pointer-events-none absolute inset-0" />
                      </div>
                      <div
                        className={`flipbook-face flipbook-face-back ${
                          spreadAnim.dir === "next" ? "rounded-l-md" : "rounded-r-md"
                        }`}
                      >
                        {renderPageSurface(
                          leafBackPage,
                          spreadAnim.dir === "next" ? "left" : "right",
                        )}
                        <div className="flipbook-turn-sheen-back pointer-events-none absolute inset-0" />
                      </div>
                    </div>
                  )}

                  {/* Interactive page turn click targets */}
                  {canGoPrev && !isAnimating && (
                    <button
                      type="button"
                      aria-label="Turn to previous page"
                      onClick={goPrev}
                      className="group absolute inset-y-0 left-0 z-20 w-1/2 cursor-w-resize bg-transparent"
                    >
                      <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white opacity-0 transition group-hover:opacity-100">
                        Prev
                      </span>
                    </button>
                  )}
                  {canGoNext && !isAnimating && (
                    <button
                      type="button"
                      aria-label="Turn to next page"
                      onClick={goNext}
                      className="group absolute inset-y-0 right-0 z-20 w-1/2 cursor-e-resize bg-transparent"
                    >
                      <span className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white opacity-0 transition group-hover:opacity-100">
                        Next
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom controls & page scrubber */}
      {!loadingDoc && !errorMsg && totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/80 bg-card/80 px-4 py-3 backdrop-blur">
          <button
            type="button"
            disabled={!canGoPrev || isAnimating}
            onClick={goPrev}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary hover:text-primary disabled:opacity-40"
          >
            <ChevronLeft className="size-3.5" />
            Previous
          </button>

          <div className="flex flex-1 items-center justify-center gap-3 px-2">
            <input
              type="range"
              aria-label="Jump to page"
              min={1}
              max={totalPages}
              value={isMobile ? singlePage : (activeSpread.right ?? activeSpread.left ?? 1)}
              onChange={(e) => jumpToPage(Number(e.target.value))}
              className="h-1.5 w-full max-w-[260px] cursor-pointer accent-[var(--primary)]"
            />
            <span className="shrink-0 text-xs font-semibold text-muted-foreground">
              {isMobile ? `${singlePage}/${totalPages}` : `${activeSpread.right ?? activeSpread.left ?? 1}/${totalPages}`}
            </span>
          </div>

          <button
            type="button"
            disabled={!canGoNext || isAnimating}
            onClick={goNext}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:border-primary hover:text-primary disabled:opacity-40"
          >
            Next
            <ChevronRight className="size-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
