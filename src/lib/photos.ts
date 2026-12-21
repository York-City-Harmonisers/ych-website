// Pixel sizes of the photographs in public/, so every <img> can carry width
// and height and the page never shifts as they load. Add a line when you add a
// photograph.
export const PHOTO_SIZES: Record<string, { width: number; height: number }> = {
  "/choirs-at-christmas-2026.jpg": { width: 1200, height: 1600 },
  "/group-photo.jpg": { width: 1598, height: 1162 },
  "/harmony-for-the-holidays-2026.jpg": { width: 2048, height: 1536 },
  "/harrogate2025.jpg": { width: 1995, height: 1175 },
  "/nick.jpg": { width: 574, height: 575 },
  "/yccf2025.jpg": { width: 2000, height: 1096 },
};

/** width and height attributes for a photograph in public/, if known. */
export function photoSize(src: string): { width?: number; height?: number } {
  return PHOTO_SIZES[src] ?? {};
}
