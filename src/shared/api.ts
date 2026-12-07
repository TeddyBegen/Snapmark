// The bridge the preload script exposes as window.snapmark (see electron/preload.ts).

export type CaptureMode = "region" | "screen";

/** A rectangle in the overlay window's CSS pixels (DIP). */
export interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OverlayInit {
  /** JPEG of the frozen screen, shown as the overlay background. */
  image: Uint8Array;
  width: number;
  height: number;
}

export interface SnapmarkApi {
  // Editor
  capture(mode: CaptureMode): void;
  onLoadImage(cb: (png: Uint8Array) => void): () => void;
  copyImage(png: Uint8Array): Promise<void>;
  readClipboardImage(): Promise<Uint8Array | null>;
  saveImage(png: Uint8Array): Promise<string | null>;
  openImage(): Promise<Uint8Array | null>;
  shortcut(): Promise<string>;
  onSmoke(cb: () => void): () => void;
  smokeResult(png: Uint8Array): void;
  // Overlay
  onOverlayInit(cb: (init: OverlayInit) => void): () => void;
  overlayReady(): void;
  overlaySelect(rect: SelectionRect): void;
  overlayCancel(): void;
}

declare global {
  interface Window {
    snapmark: SnapmarkApi;
  }
}
