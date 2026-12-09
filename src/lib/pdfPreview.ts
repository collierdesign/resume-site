import type { PdfPreviewPage } from "../types";
import { getDocument } from "./pdf";
import { uploadImage } from "./storage";

export async function uploadPdfPreview(
  source: File | string,
  onProgress: (done: number, total: number) => void
): Promise<PdfPreviewPage[]> {
  const input = typeof source === "string"
    ? { url: source }
    : { data: new Uint8Array(await source.arrayBuffer()) };
  const task = getDocument({ ...input, isEvalSupported: false });
  const canvas = document.createElement("canvas");
  try {
    const pdf = await task.promise;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("当前浏览器无法生成 PDF 长图");

    const images: PdfPreviewPage[] = [];
    onProgress(0, pdf.numPages);
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const original = page.getViewport({ scale: 1 });
      const scale = Math.min(1200 / original.width, 1800 / original.height);
      const viewport = page.getViewport({ scale });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvasContext: context, viewport }).promise;
      const image = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error(`无法生成第 ${pageNumber} 页图片`));
        }, "image/webp", 0.82);
      });
      const extension = image.type === "image/webp" ? "webp" : "png";
      const url = await uploadImage(image, `pdf-page-${pageNumber}.${extension}`);
      images.push({ url, width: canvas.width, height: canvas.height });
      page.cleanup();
      onProgress(pageNumber, pdf.numPages);
    }
    return images;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
    await task.destroy().catch(() => {});
  }
}
