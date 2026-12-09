import type { WorkItem } from "../types";

export function WorkCover({ item, src, onError }: {
  item: WorkItem;
  src: string;
  onError?: () => void;
}) {
  const crop = item.pdfCover;
  const cropped = crop?.url === src && crop.width > 0 && crop.height > 0;
  const page = item.pdfPages?.find((entry) => entry.url === src);
  const ratio = page && page.width > 0 && page.height > 0
    ? page.width / page.height
    : undefined;
  return (
    <div className="relative overflow-hidden" style={{ aspectRatio: cropped
      ? crop.aspectRatio ?? (ratio ? ratio * crop.width / crop.height : 16 / 9)
      : ratio }}>
      <img
        src={src}
        alt={item.title}
        loading="lazy"
        onError={onError}
        className={cropped ? "absolute block max-w-none" : "block h-auto min-h-px w-full"}
        style={cropped ? {
          width: `${100 / crop.width}%`,
          height: `${100 / crop.height}%`,
          left: `${-100 * crop.x / crop.width}%`,
          top: `${-100 * crop.y / crop.height}%`,
        } : undefined}
      />
    </div>
  );
}
