import { desktopCapturer, screen, type Display, type NativeImage } from "electron";
import type { SelectionRect } from "../src/shared/api";

export interface ScreenShot {
  display: Display;
  image: NativeImage;
  /** Image pixels per display DIP (usually the display's scale factor). */
  scale: number;
}

/** Captures the whole display under the mouse cursor at its native resolution. */
export async function captureDisplayUnderCursor(): Promise<ScreenShot> {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { width, height } = display.bounds;
  const thumbnailSize = {
    width: Math.round(width * display.scaleFactor),
    height: Math.round(height * display.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize });
  if (sources.length === 0) throw new Error("No screen could be captured");
  const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0];
  const image = source.thumbnail;
  const scale = image.getSize().width / width;
  return { display, image, scale };
}

/** Crops a DIP selection out of a screenshot, clamped to the image. */
export function cropSelection(shot: ScreenShot, rect: SelectionRect): NativeImage | null {
  const size = shot.image.getSize();
  const x = Math.max(0, Math.round(rect.x * shot.scale));
  const y = Math.max(0, Math.round(rect.y * shot.scale));
  const right = Math.min(size.width, Math.round((rect.x + rect.width) * shot.scale));
  const bottom = Math.min(size.height, Math.round((rect.y + rect.height) * shot.scale));
  if (right - x < 1 || bottom - y < 1) return null;
  return shot.image.crop({ x, y, width: right - x, height: bottom - y });
}
