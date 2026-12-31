"use client";

import { type PDFDocumentProxy, type RenderTask, GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { EmptyState, Skeleton } from "@/components/shared/states";
import { Button } from "@/components/ui/button";

GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
/** Long documents come a few pages at a time. */
const PAGES_AT_ONCE = 3;

/** Draws a PDF in the page. Phones cannot show one by themselves. */
export default function PdfPages({ url, name }: { url: string; name: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [shown, setShown] = useState(PAGES_AT_ONCE);
  useEffect(() => {
    const loading = getDocument({ url, withCredentials: true });
    let isCurrent = true;
    loading.promise.then((next) => isCurrent && setPdf(next), () => isCurrent && setHasFailed(true));
    return () => {
      isCurrent = false;
      // Next.js keeps a page that was left, and shows it again on the way back. The closed document must not be there then.
      setPdf(null);
      void loading.destroy();
    };
  }, [url]);
  if (hasFailed) return <EmptyState>The preview could not be shown. Download the file to open it.</EmptyState>;
  if (!pdf) return <div role="status"><span className="sr-only">Loading the preview</span><Skeleton className="h-96 rounded-lg" /></div>;
  const count = Math.min(shown, pdf.numPages);
  return (
    <div className="flex flex-col gap-3">
      <ol aria-label={`Pages of ${name}`} className="flex max-h-[80vh] flex-col gap-3 overflow-y-auto rounded-lg bg-muted p-2 sm:p-3" tabIndex={0}>
        {Array.from({ length: count }, (_, index) => <li key={index}><Page pdf={pdf} number={index + 1} /></li>)}
      </ol>
      <div className="flex flex-wrap items-center gap-3">
        <p role="status" className="text-muted-foreground tabular-nums">{count} of {pdf.numPages} {pdf.numPages === 1 ? "page" : "pages"}</p>
        {count < pdf.numPages && <Button variant="outline" onClick={() => setShown(count + PAGES_AT_ONCE)}>Show more pages</Button>}
      </div>
    </div>
  );
}

function Page({ pdf, number }: { pdf: PDFDocumentProxy; number: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let task: RenderTask | null = null;
    let isCurrent = true;
    void pdf.getPage(number).then((page) => {
      const target = canvas.current;
      if (!isCurrent || !target) return;
      const { width } = page.getViewport({ scale: 1 });
      // Sharp on phone screens, without filling the memory of a cheap one.
      const viewport = page.getViewport({ scale: (target.parentElement!.clientWidth * Math.min(window.devicePixelRatio, 2)) / width });
      target.width = viewport.width;
      target.height = viewport.height;
      task = page.render({ canvas: target, viewport });
      task.promise.catch(() => undefined);
    }, () => undefined);
    return () => {
      isCurrent = false;
      task?.cancel();
    };
  }, [pdf, number]);
  return <canvas ref={canvas} role="img" aria-label={`Page ${number}. Its words are in the plain text below.`} className="w-full border bg-card" />;
}
