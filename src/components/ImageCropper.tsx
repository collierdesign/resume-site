import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X, Check, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import type { PdfCover } from "../types";

/**
 * 专业图片裁剪预览窗口（视窗固定、图片移动缩放方案）。
 * - 拖动图片平移，滚轮/滑杆缩放
 * - 原图比例、常用比例和自定义宽高比
 * - 三分线网格、暗角遮罩、实时结果预览、输出尺寸提示
 */
const RATIOS: { label: string; value: number | null }[] = [
  { label: "原比例", value: null },
  { label: "2:3", value: 2 / 3 },
  { label: "3:4", value: 3 / 4 },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "3:2", value: 3 / 2 },
  { label: "16:9", value: 16 / 9 },
];

const MAX_OUT_W = 1600;

type Pt = { x: number; y: number };

export type CropJob =
  | { file: File; onConfirm: (file: File) => void }
  | { pageUrl: string; initial?: PdfCover; onSelect: (crop: PdfCover) => void };

export function ImageCropper(props: CropJob & { onCancel: () => void }) {
  const { onCancel } = props;
  const source = "pageUrl" in props ? props.pageUrl : props.file;
  const initial = "pageUrl" in props ? props.initial : undefined;
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  // undefined 表示还原已保存的选区，null 表示完整原图比例。
  const [ratio, setRatio] = useState<number | null | undefined>(
    initial ? undefined : "pageUrl" in props ? null : 4 / 3
  );
  const [customWidth, setCustomWidth] = useState("");
  const [customHeight, setCustomHeight] = useState("");
  const customRatio = Number(customWidth) / Number(customHeight);
  const validRatio = Number(customWidth) > 0 && Number(customHeight) > 0 &&
    !!img && customRatio >= 1 / img.height && customRatio <= img.width;
  const pendingRatio = !!(customWidth || customHeight) && (!validRatio || customRatio !== ratio);
  const [loadError, setLoadError] = useState(false);
  const [stage, setStage] = useState({ width: 480, height: 360 });
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState<Pt>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<Pt>({ x: 0, y: 0 });
  const offsetStart = useRef<Pt>({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width && height) setStage({ width, height });
    });
    observer.observe(stageRef.current!);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      observer.disconnect();
      document.body.style.overflow = previous;
    };
  }, []);

  /* 加载图片 */
  useEffect(() => {
    const url = typeof source === "string" ? source : URL.createObjectURL(source);
    const im = new Image();
    im.onload = () => setImg(im);
    im.onerror = () => setLoadError(true);
    im.src = url;
    return () => {
      im.onload = im.onerror = null;
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  }, [source]);

  /* 裁剪框尺寸（按舞台内最大适配） */
  const crop = useMemo(() => {
    const original = img ? img.width / img.height : 4 / 3;
    const r = ratio === undefined && initial
      ? original * initial.width / initial.height
      : ratio ?? original;
    let w = stage.width * 0.88;
    let h = w / r;
    if (h > stage.height * 0.88) {
      h = stage.height * 0.88;
      w = h * r;
    }
    return { w, h, r };
  }, [ratio, img, stage, initial]);

  /* 最小缩放：保证图片 cover 裁剪框 */
  const minScale = useMemo(() => {
    if (!img) return 1;
    return Math.max(crop.w / img.width, crop.h / img.height);
  }, [img, crop]);

  /* 初始/比例变化时重置缩放居中 */
  useEffect(() => {
    if (!img) return;
    if (ratio === undefined && initial && initial.url === source) {
      const s = crop.w / (initial.width * img.width);
      setScale(s);
      setOffset({
        x: (0.5 - initial.x - initial.width / 2) * img.width * s,
        y: (0.5 - initial.y - initial.height / 2) * img.height * s,
      });
      return;
    }
    setScale(minScale);
    setOffset({ x: 0, y: 0 });
  }, [img, minScale, crop.w, crop.h, initial, source, ratio]);

  const clampOffset = useCallback(
    (o: Pt, s: number): Pt => {
      if (!img) return o;
      const dw = img.width * s;
      const dh = img.height * s;
      const maxX = Math.max(0, (dw - crop.w) / 2);
      const maxY = Math.max(0, (dh - crop.h) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, o.x)),
        y: Math.max(-maxY, Math.min(maxY, o.y)),
      };
    },
    [img, crop]
  );

  const applyScale = useCallback(
    (s: number) => {
      const ns = Math.max(minScale, Math.min(minScale * 6, s));
      setScale(ns);
      setOffset((o) => clampOffset(o, ns));
    },
    [minScale, clampOffset]
  );

  /* 拖动 */
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    offsetStart.current = offset;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    setOffset(
      clampOffset(
        { x: offsetStart.current.x + dx, y: offsetStart.current.y + dy },
        scale
      )
    );
  };
  const onPointerUp = () => setDragging(false);

  /* 滚轮缩放 */
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    applyScale(scale * (e.deltaY < 0 ? 1.06 : 0.94));
  };

  /* 输出裁剪结果 */
  const confirm = async () => {
    if (!img || busy) return;
    setBusy(true);
    try {
      // 输出宽度：按显示比例换算——裁剪框像素对应图片像素 = crop.w / scale
      const srcW = crop.w / scale;
      const srcH = crop.h / scale;
      const sx = (img.width - srcW) / 2 - offset.x / scale;
      const sy = (img.height - srcH) / 2 - offset.y / scale;
      if ("pageUrl" in props) {
        props.onSelect({
          url: props.pageUrl, aspectRatio: crop.r, x: sx / img.width, y: sy / img.height,
          width: srcW / img.width, height: srcH / img.height,
        });
        return;
      }
      const outWidth = Math.max(1, Math.min(MAX_OUT_W, Math.round(srcW)));
      const outHeight = Math.max(1, Math.round(outWidth / crop.r));

      const canvas = document.createElement("canvas");
      canvas.width = outWidth;
      canvas.height = outHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, outWidth, outHeight);


      ctx.drawImage(img, sx, sy, srcW, srcH, 0, 0, outWidth, outHeight);
      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, "image/jpeg", 0.92)
      );
      if (!blob) throw new Error("导出失败");
      const name = props.file.name.replace(/\.[^.]+$/, "") + "-crop.jpg";
      props.onConfirm(new File([blob], name, { type: "image/jpeg" }));
    } finally {
      setBusy(false);
    }
  };

  /* 实时预览（小图） */
  const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!img || !previewRef.current) return;
    const cv = previewRef.current;
    const pw = Math.max(1, Math.round(Math.min(150, 180 * crop.r)));
    const ph = Math.max(1, Math.round(Math.min(180, 150 / crop.r)));
    cv.width = pw;
    cv.height = ph;
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, pw, ph);
    const sx = (img.width - crop.w / scale) / 2 - offset.x / scale;
    const sy = (img.height - crop.h / scale) / 2 - offset.y / scale;
    ctx.drawImage(img, sx, sy, crop.w / scale, crop.h / scale, 0, 0, pw, ph);
  }, [img, scale, offset, crop]);

  const outSizeText = img
    ? `${Math.round(crop.w / scale)} × ${Math.round(crop.h / scale)} px`
    : "";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm">
      <div role="dialog" aria-label="裁剪封面" aria-modal="true" className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto overscroll-contain border border-white/15 bg-[#101010]">
        {/* 标题栏 */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3">
          <p className="text-xs uppercase tracking-[0.25em] text-white/70">
            裁剪封面 · Crop & Preview
          </p>
          <button
            onClick={onCancel}
            className="text-white/50 hover:text-white"
            aria-label="关闭"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid gap-5 p-5 md:grid-cols-[1fr_190px]">
          {/* 工作区 */}
          <div
            ref={stageRef}
            className="relative h-[min(40dvh,400px)] min-w-0 select-none overflow-hidden bg-black md:h-[400px]"
            style={{
              width: "100%",
              cursor: dragging ? "grabbing" : "grab",
              touchAction: "none",
            }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={onPointerUp}
            onWheel={onWheel}
          >
            {loadError && <p role="alert" className="p-5 text-sm text-rose-300">图片加载失败，请重新选择页面。</p>}
            {img && (
              <img
                src={img.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute"
                style={{
                  width: img.width * scale,
                  height: img.height * scale,
                  left: (stage.width - img.width * scale) / 2 + offset.x,
                  top: (stage.height - img.height * scale) / 2 + offset.y,
                  maxWidth: "none",
                }}
              />
            )}
            {/* 暗角 + 裁剪框 */}
            <div
              className="pointer-events-none absolute"
              style={{
                left: (stage.width - crop.w) / 2,
                top: (stage.height - crop.h) / 2,
                width: crop.w,
                height: crop.h,
                boxShadow: "0 0 0 9999px rgba(0,0,0,.62)",
                outline: "1px solid rgba(255,255,255,.9)",
              }}
            >
              {/* 三分线 */}
              {[1, 2].map((i) => (
                <div key={"v" + i} className="absolute top-0 bottom-0 w-px bg-white/35" style={{ left: `${(i * 100) / 3}%` }} />
              ))}
              {[1, 2].map((i) => (
                <div key={"h" + i} className="absolute left-0 right-0 h-px bg-white/35" style={{ top: `${(i * 100) / 3}%` }} />
              ))}
            </div>
          </div>

          {/* 控制面板 */}
          <div className="flex flex-col gap-4">
            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.25em] text-white/40">
                比例 / Ratio
              </p>
              <div className="flex flex-wrap gap-1.5">
                {RATIOS.map((r) => (
                  <button
                    key={r.label}
                    onClick={() => {
                      setRatio(r.value);
                      setCustomWidth("");
                      setCustomHeight("");
                    }}
                    className={`border px-2.5 py-1 text-[11px] transition ${
                      ratio === r.value
                        ? "border-white bg-white text-black"
                        : "border-white/20 text-white/70 hover:border-white/50"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {"pageUrl" in props && (
                <div className="mt-3 text-xs text-white/70">
                  <p>自定义宽高比</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <input type="number" min="0" step="any" placeholder="宽" aria-label="比例宽度"
                      className="min-w-0 flex-1 border border-white/20 bg-transparent p-1.5"
                      value={customWidth} onChange={(e) => setCustomWidth(e.target.value)} />
                    <span>:</span>
                    <input type="number" min="0" step="any" placeholder="高" aria-label="比例高度"
                      className="min-w-0 flex-1 border border-white/20 bg-transparent p-1.5"
                      value={customHeight} onChange={(e) => setCustomHeight(e.target.value)} />
                    <button type="button" disabled={!validRatio} onClick={() => setRatio(customRatio)}
                      className="border border-white/30 p-1.5 disabled:opacity-40">应用</button>
                  </div>
                  <p className="mt-2">{pendingRatio ? "输入有效宽高后点「应用」" : "拖动图片调整位置"}</p>
                </div>
              )}
            </div>

            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.25em] text-white/40">
                缩放 / Zoom
              </p>
              <div className="flex items-center gap-2">
                <button onClick={() => applyScale(scale * 0.9)} className="text-white/60 hover:text-white">
                  <ZoomOut size={15} />
                </button>
                <input
                  type="range"
                  aria-label="裁剪缩放"
                  min={minScale}
                  max={minScale * 6}
                  step={minScale * 0.02}
                  value={scale}
                  onChange={(e) => applyScale(parseFloat(e.target.value))}
                  className="w-full accent-white"
                />
                <button onClick={() => applyScale(scale * 1.1)} className="text-white/60 hover:text-white">
                  <ZoomIn size={15} />
                </button>
              </div>
              <button
                onClick={() => {
                  setScale(minScale);
                  setOffset({ x: 0, y: 0 });
                }}
                className="mt-2 inline-flex items-center gap-1 text-[10px] uppercase tracking-[0.2em] text-white/45 hover:text-white"
              >
                <RotateCcw size={11} /> 重置 Reset
              </button>
            </div>

            <div>
              <p className="mb-2 text-[10px] uppercase tracking-[0.25em] text-white/40">
                预览 / Preview
              </p>
              <canvas ref={previewRef} className="border border-white/15" />
              <p className="mt-1 text-[10px] text-white/40">输出 {outSizeText}</p>
            </div>

            <div className="mt-auto flex gap-2">
              <button
                onClick={onCancel}
                className="flex-1 border border-white/20 px-3 py-2.5 text-[11px] uppercase tracking-[0.2em] text-white/70 hover:bg-white/5"
              >
                取消
              </button>
              <button
                onClick={confirm}
                disabled={!img || busy || pendingRatio}
                className="flex flex-1 items-center justify-center gap-1.5 bg-white px-3 py-2.5 text-[11px] uppercase tracking-[0.2em] text-black hover:bg-white/90 disabled:opacity-60"
              >
                <Check size={13} /> {busy ? "导出…" : "使用裁剪"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
