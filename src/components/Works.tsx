import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion, AnimatePresence, useDragControls } from "framer-motion";
import { ArrowUpRight, Download, ChevronLeft, ChevronRight, Minus, Plus, X, Maximize } from "lucide-react";
import { WorkCover } from "./WorkCover";
import { SectionHead } from "./SectionHead";
import { useConfig } from "../lib/useConfig";
import type { WorkItem } from "../types";

const WorkPdf = lazy(() => import("./WorkPdf"));

const W = { "--w-from": 400, "--w-to": 700 } as React.CSSProperties;

/** 折叠阈值：超过该数量显示"查看更多" */
const COLLAPSE_AT = 6;

export function Works() {
  const cfg = useConfig();
  const works: WorkItem[] = cfg.works.items || [];
  const [active, setActive] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  function openWork(index: number) {
    window.history.pushState({ ...window.history.state, workModal: true }, "");
    setActive(index);
  }

  useEffect(() => {
    const close = () => setActive(null);
    window.addEventListener("popstate", close);
    return () => window.removeEventListener("popstate", close);
  }, []);

  if (works.length === 0) return null;

  /* 超过 6 个时默认折叠，点"查看更多"展开全部 */
  const list =
    expanded || works.length <= COLLAPSE_AT ? works : works.slice(0, COLLAPSE_AT);

  /* 奇偶分列 → 右列整体下沉，任何断点下都是两列错位 */
  const leftCol = list.filter((_, i) => i % 2 === 0);
  const rightCol = list.filter((_, i) => i % 2 === 1);

  return (
    <section id="works" className="section-pad relative overflow-hidden">
      <div className="relative mx-auto w-full max-w-[1440px] px-4 md:px-10 lg:px-16">
        <SectionHead
          index="03"
          label="Works"
          meta={`${String(works.length).padStart(2, "0")} Projects · 2023—2026`}
        />

        <div className="mt-10 flex flex-col gap-6 md:mt-16 md:flex-row md:items-end md:justify-between md:gap-16">
          <Reveal>
            <h2
              data-cursor-lens
              className="w-anim display text-balance text-[clamp(2.2rem,4.6vw,4.4rem)] leading-[1.08] text-[color:var(--fg)]"
              style={W}
            >
              {cfg.works.headline}
            </h2>
          </Reveal>
          <Reveal delay={0.1}>
            <p className="max-w-[30ch] text-[0.88rem] leading-[1.9] text-[color:var(--muted)] md:pb-3 md:text-right">
              选择一件作品，查看完整案例与过程记录。
            </p>
          </Reveal>
        </div>

        {/* 移动端：单列大图（顺序排列） */}
        <div className="mt-14 flex flex-col gap-14 md:hidden">
          {list.map((w, i) => (
            <WorkCard
              key={`M-${i}`}
              item={w}
              index={i}
              onOpen={() => openWork(i)}
            />
          ))}
        </div>

        {/* 桌面端：两列错位排布，右列下沉 */}
        <div className="hidden md:mt-20 md:grid md:grid-cols-2 md:gap-x-10 lg:gap-x-14">
          <div className="flex flex-col gap-24">
            {leftCol.map((w, i) => (
              <WorkCard
                key={`L-${i}`}
                item={w}
                index={i * 2}
                onOpen={() => openWork(i * 2)}
              />
            ))}
          </div>
          <div className="flex flex-col gap-24 md:pt-36 lg:pt-44">
            {rightCol.map((w, i) => (
              <WorkCard
                key={`R-${i}`}
                item={w}
                index={i * 2 + 1}
                onOpen={() => openWork(i * 2 + 1)}
              />
            ))}
          </div>
        </div>

        {/* 超过阈值时的 展开/收起 */}
        {works.length > COLLAPSE_AT && (
          <div className="mt-16 flex flex-col items-center gap-3 md:mt-24">
            <button
              onClick={() => {
                setExpanded((v) => !v);
                if (expanded) {
                  // 收起后滚回作品区顶部，避免停留在空白处
                  document
                    .getElementById("works")
                    ?.scrollIntoView({ behavior: "smooth" });
                }
              }}
              className="eyebrow group/btn flex items-center gap-3 border border-[color:var(--fg)]/40 px-8 py-4 text-[10px] text-[color:var(--fg)] transition-colors duration-500 hover:border-[color:var(--fg)] hover:bg-[color:var(--fg)] hover:text-[color:var(--bg)]"
            >
              {expanded
                ? "收起 · Show Less"
                : `查看更多 · View More（${works.length - COLLAPSE_AT}）`}
            </button>
            {!expanded && (
              <span className="eyebrow tnum text-[9px] text-[color:var(--muted)]">
                {String(works.length).padStart(2, "0")} Projects in total
              </span>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {active !== null && works[active] && (
          <WorkViewer
            key="modal"
            item={works[active]}
            index={active}
            total={works.length}
            onClose={() => {
              setActive(null);
              if (window.history.state?.workModal) window.history.back();
            }}
            onPrev={() => setActive((active - 1 + works.length) % works.length)}
            onNext={() => setActive((active + 1) % works.length)}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

/* ───────────────── 卡片 ───────────────── */
function WorkCard({
  item,
  index,
  onOpen,
}: {
  item: WorkItem;
  index: number;
  onOpen: () => void;
}) {
  /* 手机端：封面跨过屏幕中线偏上（约 43% 高度）的触发线时说明条自动弹出；整卡划过线后自动收起。
     用 rAF + getBoundingClientRect 直接判定，滚动再快（含锚点跳转）也不会漏判 —— 之前
     IntersectionObserver 窄带方案在快速滚动时会漏掉第一个作品的弹出/收起 */
  const coverRef = useRef<HTMLDivElement>(null);
  const [failedCovers, setFailedCovers] = useState<string[]>([]);
  const firstPdfPage = item.pdfPages?.[0];
  const cover = [item.pdfCover?.url, item.cover, ...(item.gallery || []), firstPdfPage?.url].find(
    (src) => src && !failedCovers.includes(src)
  );
  const [veilUp, setVeilUp] = useState(false);
  useEffect(() => {
    const el = coverRef.current;
    if (!el || !window.matchMedia("(max-width: 767px)").matches) return;
    let raf = 0;
    const check = () => {
      raf = 0;
      const rect = el.getBoundingClientRect();
      const line = window.innerHeight * 0.43;
      setVeilUp(rect.top <= line && rect.bottom >= line);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <motion.button
      onClick={onOpen}
      initial={{ opacity: 0, y: 32 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{
        duration: 1,
        delay: (index % 2) * 0.08,
        ease: [0.22, 1, 0.36, 1],
      }}
      className="group block w-full touch-manipulation text-left"
    >
      <div
        ref={coverRef}
        className="relative aspect-video w-full overflow-hidden ring-1 ring-inset ring-[color:var(--line)]"
      >
        {cover ? (
          <WorkCover
            key={cover}
            item={item}
            src={cover}
            onError={() => setFailedCovers((failed) => [...failed, cover])}
          />
        ) : item.pdf ? (
          <Suspense fallback={<div className="aspect-video bg-[color:var(--bg)]" />}>
            <WorkPdf key={item.pdf} url={item.pdf} title={item.title} cover />
          </Suspense>
        ) : (
          <div className="relative aspect-video w-full">
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(155deg, #fdfcfa 0%, #f4f2ed 58%, #ece7de 100%)",
              }}
            />
            <div className="absolute left-1/2 top-1/2 h-9 w-9 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-[color:var(--accent)]/35" />
          </div>
        )}

        {/* 说明条：桌面端滑过弹出（hover）；手机端只随滚动位置自动弹出/收起，
            不响应触摸的 hover 模拟（否则按住封面一会就卡在弹出状态） */}
        <div
          className={`work-veil absolute inset-x-0 bottom-0 px-3 py-3.5 transition-transform duration-[900ms] ease-silk md:px-4 md:py-4 ${
            veilUp ? "translate-y-0" : "translate-y-full"
          } md:group-hover:translate-y-0`}
        >
          <p className="line-clamp-3 text-[0.72rem] leading-[1.8] text-[color:var(--fg)]/80 md:text-[0.78rem]">
            {item.description}
          </p>
          <span className="eyebrow mt-3.5 flex items-center gap-3 text-[12px] text-[color:var(--accent)]">
            详情 <ArrowUpRight size={14} />
          </span>
        </div>
      </div>

      {/* 图片下方固定信息：标题居左，右侧为标签组（年份在英文标签正上方） */}
      <div className="mt-3 flex items-end justify-between gap-3 md:mt-4 md:gap-4">
        <h3
          data-cursor-lens
          className="w-anim display text-[1rem] leading-snug text-[color:var(--fg)] md:text-[1.35rem]"
          style={W}
        >
          {item.title}
        </h3>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="eyebrow tnum text-[9px] text-[color:var(--fg)]/45 md:text-[10px]">
            {item.year}
          </span>
          <span className="eyebrow text-[8px] md:text-[9px]">{item.tag}</span>
        </div>
      </div>
    </motion.button>
  );
}

/* ───────────────── 进场 ───────────────── */
function Reveal({
  children,
  delay = 0,
}: {
  children: React.ReactNode;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay }}
    >
      {children}
    </motion.div>
  );
}

type ViewerProps = {
  item: WorkItem;
  index: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
};

function WorkViewer(props: ViewerProps) {
  const [mobile, setMobile] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [expanded, setExpanded] = useState(false);
  const dragControls = useDragControls();
  const panel = useRef<HTMLDivElement>(null);
  const callbacks = useRef(props);
  callbacks.current = props;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const resize = () => setMobile(mq.matches);
    mq.addEventListener("change", resize);
    const previous = document.body.style.overflow;
    const opener = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.repeat) callbacks.current.onClose();
      if (e.key === "Tab" && panel.current) {
        const controls = Array.from(panel.current.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, a[href], [tabindex="0"]'
        )).filter((el) => el.getClientRects().length > 0);
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
      if (e.target instanceof HTMLInputElement || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        if (e.key === "ArrowLeft") callbacks.current.onPrev();
        else callbacks.current.onNext();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      mq.removeEventListener("change", resize);
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
      opener?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[60] flex items-end bg-black/50 md:bg-[#141412]"
      onClick={props.onClose}
    >
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={props.item.title}
        tabIndex={-1}
        initial={{ y: mobile ? "100%" : 0 }}
        animate={{ y: 0 }}
        exit={{ y: mobile ? "100%" : 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        drag={mobile ? "y" : false}
        dragListener={false}
        dragControls={dragControls}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.4, bottom: 0.3 }}
        onDragEnd={(_, info) => {
          if (info.offset.y < -50 || info.velocity.y < -400) setExpanded(true);
          else if (info.offset.y > 100 || info.velocity.y > 600) {
            if (expanded) setExpanded(false);
            else props.onClose();
          }
        }}
        className={`flex w-full flex-col overflow-hidden bg-[#141412] text-white outline-none transition-[height] duration-300 md:h-[100dvh] md:rounded-none ${expanded ? "h-[100dvh]" : "h-[85dvh] rounded-t-2xl"}`}
        onClick={(e) => e.stopPropagation()}
      >
        {mobile && (
          <button
            type="button"
            aria-label={expanded ? "收起详情" : "展开详情"}
            className="flex h-7 shrink-0 touch-none items-center justify-center"
            onPointerDown={(e) => dragControls.start(e)}
            onClick={() => setExpanded((value) => !value)}
          >
            <span className="h-1 w-12 rounded-full bg-white/40" />
          </button>
        )}
        <WorkContent key={props.index} {...props} />
      </motion.div>
    </motion.div>
  );
}

function WorkContent({ item, index, total, onPrev, onNext, onClose }: ViewerProps) {
  const viewport = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(100);
  const [ratio, setRatio] = useState<number | null>(null);
  const gallery = item.gallery?.length ? item.gallery : item.cover && !item.pdf ? [item.cover] : [];
  const pageRatio = item.pdfPages?.reduce((smallest, page) =>
    page.width && page.height ? Math.min(smallest, page.width / page.height) : smallest, Infinity
  );
  const aspect = ratio ?? pageRatio ?? Infinity;
  const fit = Math.min(size.width, size.height * Math.max(0.45, aspect));
  const width = fit * zoom / 100;
  const anchor = useRef<{ x: number; y: number } | null>(null);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const view = viewport.current!;
    const measure = () => setSize({ width: view.clientWidth, height: view.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    return () => observer.disconnect();
  }, []);

  function changeZoom(value: number) {
    const view = viewport.current!;
    const content = media.current!;
    const next = Math.max(40, Math.min(300, value));
    if (next === zoom) return;
    // 保持视口中心对应的画面位置。顶部缩放时仍从第一页开始。
    anchor.current = {
      x: content.offsetWidth > view.clientWidth ? (view.scrollLeft + view.clientWidth / 2) / content.offsetWidth : 0.5,
      y: view.scrollTop > 1 ? (view.scrollTop + view.clientHeight / 2) / content.offsetWidth : 0,
    };
    setZoom(next);
  }

  useLayoutEffect(() => {
    const view = viewport.current!;
    if (!anchor.current) return;
    view.scrollLeft = anchor.current.x * width - view.clientWidth / 2;
    view.scrollTop = Math.max(0, anchor.current.y * width - view.clientHeight / 2);
    anchor.current = null;
  }, [width, zoom]);

  const files = item.pdfFiles?.length ? item.pdfFiles : item.pdf ? [{ url: item.pdf, name: "打开原文件" }] : [];
  const control = "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full hover:bg-white/10 focus-visible:outline focus-visible:outline-white disabled:opacity-30";
  return (
    <>
      <header className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-white/10 bg-[#191918] px-3 pb-2 md:grid-cols-[1fr_auto_1fr] md:px-6 md:py-3">
        <div className="min-w-0">
          <h3 title={item.title} className="truncate text-base font-medium md:text-lg">{item.title}</h3>
          <p className="truncate text-xs text-white/55">{[item.tag, item.year].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="col-span-2 row-start-2 flex items-center justify-center gap-1 md:col-span-1 md:col-start-2 md:row-start-1">
          <button type="button" className={control} aria-label="缩小" disabled={zoom <= 40} onClick={() => changeZoom(zoom - 10)}><Minus size={16} /></button>
          <input type="range" min={40} max={300} step={5} value={zoom} aria-label="作品缩放" aria-valuetext={zoom + "%"}
            className="h-9 min-w-0 flex-1 accent-white md:w-36" onChange={(e) => changeZoom(Number(e.target.value))} />
          <button type="button" className={control} aria-label="放大" disabled={zoom >= 300} onClick={() => changeZoom(zoom + 10)}><Plus size={16} /></button>
          <output className="w-11 text-center text-xs tabular-nums">{zoom}%</output>
          <button type="button" onClick={() => changeZoom(100)} className="flex h-9 shrink-0 items-center gap-1.5 rounded px-2 text-xs text-white/80 hover:bg-white/10" title="恢复自适应大小">
            <Maximize size={14} /> 适应
          </button>
        </div>
        <div className="flex items-center justify-end">
          {total > 1 && <>
            <button type="button" onClick={onPrev} className={control} aria-label="上一件作品"><ChevronLeft size={19} /></button>
            <span className="text-xs tabular-nums text-white/65">{index + 1} / {total}</span>
            <button type="button" onClick={onNext} className={control} aria-label="下一件作品"><ChevronRight size={19} /></button>
          </>}
          <button type="button" onClick={onClose} className={control + " md:ml-3"} aria-label="关闭作品"><X size={20} /></button>
        </div>
      </header>
      <div
        ref={viewport}
        tabIndex={0}
        role="region"
        aria-label="作品内容"
        className="min-h-0 flex-1 overflow-auto overscroll-contain bg-[#10100f] [overflow-anchor:none] focus-visible:outline-none"
        onPointerDown={(e) => {
          const view = e.currentTarget;
          if (e.pointerType !== "mouse" || e.button !== 0 || width <= view.clientWidth ||
            !(e.target instanceof HTMLElement) || !e.target.closest("img, canvas")) return;
          e.preventDefault();
          view.setPointerCapture(e.pointerId);
          pan.current = { x: e.clientX, y: e.clientY, left: view.scrollLeft, top: view.scrollTop };
        }}
        onPointerMove={(e) => {
          if (!pan.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
          e.currentTarget.scrollLeft = pan.current.left + pan.current.x - e.clientX;
          e.currentTarget.scrollTop = pan.current.top + pan.current.y - e.clientY;
        }}
        onLostPointerCapture={() => { pan.current = null; }}
      >
        <div ref={media} className="mx-auto" style={{ width: width || "100%" }}>
          {gallery.map((src, i) => (
            <img key={src + i} src={src} alt={`${item.title} — ${i + 1}/${gallery.length}`}
              loading={i === 0 ? "eager" : "lazy"} draggable={false}
              onLoad={i === 0 ? (e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight) : undefined}
              className="block h-auto w-full select-none" />
          ))}
          {item.pdfPages?.length ? item.pdfPages.map((page, i) => (
            <img key={page.url} src={page.url} width={page.width} height={page.height}
              loading={i === 0 ? "eager" : "lazy"} decoding="async" draggable={false}
              alt={`${item.title}，第 ${i + 1} 页`} className="block h-auto w-full select-none bg-white" />
          )) : item.pdf && (
            <Suspense fallback={<p role="status" className="p-6">正在加载 PDF…</p>}>
              <WorkPdf url={item.pdf} title={item.title} onAspectRatio={gallery.length ? undefined : setRatio} />
            </Suspense>
          )}
        </div>
        <div className="sticky left-0 mx-auto max-w-3xl space-y-4 px-5 py-8 text-sm text-white/75 md:py-12">
          {item.description && <p className="whitespace-pre-line leading-relaxed">{item.description}</p>}
          {item.role && <p>职责 · {item.role}</p>}
          {files.map((file) => (
            <a key={file.url} href={file.url} target="_blank" rel="noreferrer"
              className="flex items-center gap-2 break-all hover:text-white">
              <Download size={15} className="shrink-0" /> {files.length > 1 ? file.name : "打开原文件"}
            </a>
          ))}
          {item.link && <a href={item.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-white">
            访问项目 <ArrowUpRight size={15} />
          </a>}
        </div>
      </div>
    </>
  );
}
