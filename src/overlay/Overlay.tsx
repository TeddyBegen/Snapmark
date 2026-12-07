import { useEffect, useRef, useState } from "react";
import type { SelectionRect } from "../shared/api";

interface Pt {
  x: number;
  y: number;
}

const CLICK_THRESHOLD = 4;

function toRect(a: Pt, b: Pt): SelectionRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/**
 * Full-screen region picker over a frozen copy of the screen. Drag to select a region,
 * click once to take the whole screen, Esc or right-click to cancel.
 */
export function Overlay() {
  const [src, setSrc] = useState<string | null>(null);
  const [imagePx, setImagePx] = useState({ w: 0, h: 0 });
  const [start, setStart] = useState<Pt | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const done = useRef(false);

  useEffect(
    () =>
      window.snapmark.onOverlayInit((init) => {
        const url = URL.createObjectURL(new Blob([init.image as BlobPart], { type: "image/jpeg" }));
        setImagePx({ w: init.width, h: init.height });
        setSrc(url);
      }),
    [],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancel();
      if (e.key === "Enter") finish({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function cancel() {
    if (done.current) return;
    done.current = true;
    window.snapmark.overlayCancel();
  }

  function finish(rect: SelectionRect) {
    if (done.current) return;
    done.current = true;
    window.snapmark.overlaySelect(rect);
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) return cancel();
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    setStart({ x: e.clientX, y: e.clientY });
  };

  const onPointerMove = (e: React.PointerEvent) => setCursor({ x: e.clientX, y: e.clientY });

  const onPointerUp = (e: React.PointerEvent) => {
    if (!start || e.button !== 0) return;
    const rect = toRect(start, { x: e.clientX, y: e.clientY });
    setStart(null);
    if (rect.width < CLICK_THRESHOLD && rect.height < CLICK_THRESHOLD) {
      finish({ x: 0, y: 0, width: window.innerWidth, height: window.innerHeight });
    } else {
      finish(rect);
    }
  };

  const sel = start && cursor ? toRect(start, cursor) : null;
  const scale = imagePx.w > 0 ? imagePx.w / window.innerWidth : 1;

  return (
    <div
      className="overlay"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      {src && (
        <img
          className="frozen"
          src={src}
          alt=""
          draggable={false}
          onLoad={() => window.snapmark.overlayReady()}
        />
      )}
      {sel ? (
        <>
          <div
            className="selection"
            style={{ left: sel.x, top: sel.y, width: sel.width, height: sel.height }}
          />
          <div
            className="size-label"
            style={{
              left: sel.x,
              top: sel.y > 30 ? sel.y - 28 : sel.y + sel.height + 6,
            }}
          >
            {Math.round(sel.width * scale)} × {Math.round(sel.height * scale)}
          </div>
        </>
      ) : (
        <div className="dim" />
      )}
      {!start && cursor && (
        <>
          <div className="crosshair-h" style={{ top: cursor.y }} />
          <div className="crosshair-v" style={{ left: cursor.x }} />
        </>
      )}
      {!start && (
        <div className="hint">Drag to capture a region · Click for the whole screen · Esc to cancel</div>
      )}
    </div>
  );
}
