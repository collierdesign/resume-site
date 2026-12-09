import type { WorkItem } from "../types";

export function WorkCover({ item, src, onError }: {
  item: WorkItem;
  src: string;
  onError?: () => void;
}) {
  const crop = item.pdfCover;
  const cropped = crop?.url === src && crop.width > 0 && crop.height > 0;
  return (
    <img
      src={src}
      alt={item.title}
      loading="lazy"
      onError={onError}
      className="absolute inset-0 block h-full w-full max-w-none object-cover"
      style={cropped ? {
        width: `${100 / crop.width}%`,
        height: `${100 / crop.height}%`,
        left: `${-100 * crop.x / crop.width}%`,
        top: `${-100 * crop.y / crop.height}%`,
      } : undefined}
    />
  );
}
