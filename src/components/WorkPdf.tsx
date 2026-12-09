import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { getDocument } from "../lib/pdf";

export default function WorkPdf({
  url,
  title,
  cover = false,
  onAspectRatio,
}: {
  url: string;
  title: string;
  cover?: boolean;
  onAspectRatio?: (ratio: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(!cover);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [renderedPage, setRenderedPage] = useState(0);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (visible || !root.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px" });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const task = getDocument({ url, isEvalSupported: false });
    task.promise.then(
      (document) => { if (active) setPdf(document); },
      () => { if (active) setError(true); },
    );
    return () => {
      active = false;
      void task.destroy().catch(() => {});
    };
  }, [url, visible]);

  useEffect(() => {
    if (!pdf) return;
    let active = true;
    let renderTask: RenderTask | undefined;

    async function render(document: PDFDocumentProxy) {
      const page = await document.getPage(pageNumber);
      const element = canvas.current;
      if (!active || !element) return;
      const context = element.getContext("2d");
      if (!context) throw new Error("Canvas unavailable");
      const original = page.getViewport({ scale: 1 });
      onAspectRatio?.(original.width / original.height);
      const maxEdge = cover ? 1000 : 1800;
      const viewport = page.getViewport({ scale: maxEdge / Math.max(original.width, original.height) });
      element.width = Math.ceil(viewport.width);
      element.height = Math.ceil(viewport.height);
      renderTask = page.render({ canvasContext: context, viewport });
      await renderTask.promise;
      if (active) setRenderedPage(pageNumber);
    }

    void render(pdf).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      renderTask?.cancel();
    };
  }, [pdf, pageNumber, cover, onAspectRatio]);

  const ready = !error && renderedPage === pageNumber;
  return (
    <div ref={root} className={cover ? "h-full" : "bg-[color:var(--bg)]"}>
      {!ready && (
        <div role={cover ? undefined : "status"} className={cover
          ? "grid aspect-video place-items-center bg-[color:var(--bg)] text-xs"
          : "grid min-h-40 place-items-center text-sm text-[color:var(--muted)]"}>
          {cover ? "PDF" : error ? "PDF 暂时无法预览，可打开原文件。" : "正在加载 PDF…"}
        </div>
      )}
      <canvas
        ref={canvas}
        role="img"
        aria-label={cover ? `${title} PDF 封面` : `${title}第 ${pageNumber} 页`}
        className={ready ? (cover ? "block h-full w-full object-cover" : "block h-auto w-full") : "hidden"}
      />
      {!cover && !error && pdf && pdf.numPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-4 text-xs">
          <button type="button" disabled={!ready || pageNumber <= 1} className="border px-3 py-2 disabled:opacity-40"
            onClick={() => setPageNumber((page) => page - 1)}>上一页</button>
          <span>{pageNumber} / {pdf.numPages}</span>
          <button type="button" disabled={!ready || pageNumber >= pdf.numPages} className="border px-3 py-2 disabled:opacity-40"
            onClick={() => setPageNumber((page) => page + 1)}>下一页</button>
        </div>
      )}
    </div>
  );
}
