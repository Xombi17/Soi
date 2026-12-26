import { useCallback, useEffect, useRef } from "react";
import { MIN_SIDE, sharpness } from "@/lib/verify";

export type Picked = { url: string; opens: boolean; large: boolean; sharp: boolean; width: number; height: number };

/** Lenient: a phone photo in focus scores in the hundreds. */
const SHARP_ENOUGH = 30;

/**
 * Object URLs for the person's pictures. They exist only in this page's memory, and every one is revoked when it is
 * replaced, when the check ends and when the screen goes.
 */
export function useObjectUrls() {
  const live = useRef(new Set<string>());
  const make = useCallback((blob: Blob) => { const url = URL.createObjectURL(blob); live.current.add(url); return url; }, []);
  const drop = useCallback((url?: string) => { if (url && live.current.delete(url)) URL.revokeObjectURL(url); }, []);
  const wipe = useCallback(() => { live.current.forEach((url) => URL.revokeObjectURL(url)); live.current.clear(); }, []);
  useEffect(() => wipe, [wipe]);
  return { make, drop, wipe };
}

/** Looks only at whether the picture opens, its size and its focus. Nothing in it is read. */
export async function inspect(url: string): Promise<Picked> {
  const img = new Image();
  img.src = url;
  try { await img.decode(); } catch { return { url, opens: false, large: false, sharp: false, width: 0, height: 0 }; }
  const { naturalWidth: width, naturalHeight: height } = img;
  const scale = Math.min(1, 640 / Math.max(width, height));
  const canvas = document.createElement("canvas");
  const w = (canvas.width = Math.max(1, Math.round(width * scale)));
  const h = (canvas.height = Math.max(1, Math.round(height * scale)));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  canvas.width = canvas.height = 0;
  return { url, opens: true, large: Math.min(width, height) >= MIN_SIDE, sharp: sharpness(grey, w, h) >= SHARP_ENOUGH, width, height };
}

export const passes = (p?: Picked) => !!p && p.opens && p.large && p.sharp;
