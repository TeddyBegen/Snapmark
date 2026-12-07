// Annotation model: every mark on a screenshot is a Shape in image pixels. Shapes stay
// editable (select, move, recolour, delete) until the image is copied or saved flat.

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ShapeBase {
  id: string;
  color: string;
  width: number;
}

export interface BoxShape extends ShapeBase, Rect {
  kind: "rect" | "ellipse";
}

export interface SegmentShape extends ShapeBase {
  kind: "arrow" | "line";
  a: Point;
  b: Point;
}

export interface StrokeShape extends ShapeBase {
  kind: "pen" | "highlighter";
  points: Point[];
}

export interface TextShape extends ShapeBase {
  kind: "text";
  x: number;
  y: number;
  text: string;
  size: number;
}

export interface ImageShape extends ShapeBase, Rect {
  kind: "image";
  src: string;
}

export type Shape = BoxShape | SegmentShape | StrokeShape | TextShape | ImageShape;
export type ShapeKind = Shape["kind"];
export type Tool = "select" | Exclude<ShapeKind, "image">;

let counter = 0;
export function newId(): string {
  counter += 1;
  return `${Date.now().toString(36)}-${counter}`;
}

/** Width in image pixels that a highlighter stroke of `width` paints. */
export const HIGHLIGHTER_SCALE = 4;

export function textFont(size: number): string {
  return `600 ${size}px "Segoe UI", system-ui, sans-serif`;
}

export const TEXT_LINE_HEIGHT = 1.25;

export function textSizeFor(width: number): number {
  return 14 + width * 4;
}

/** Measures text; injected so the model stays testable without a canvas. */
export type MeasureText = (text: string, font: string) => number;

export function normalizeRect(r: Rect): Rect {
  return {
    x: Math.min(r.x, r.x + r.w),
    y: Math.min(r.y, r.y + r.h),
    w: Math.abs(r.w),
    h: Math.abs(r.h),
  };
}

export function textBounds(s: TextShape, measure: MeasureText): Rect {
  const lines = s.text.split("\n");
  const font = textFont(s.size);
  const w = Math.max(...lines.map((l) => measure(l, font)), s.size * 0.5);
  return { x: s.x, y: s.y, w, h: lines.length * s.size * TEXT_LINE_HEIGHT };
}

export function bounds(s: Shape, measure: MeasureText): Rect {
  switch (s.kind) {
    case "rect":
    case "ellipse":
    case "image":
      return normalizeRect(s);
    case "arrow":
    case "line":
      return normalizeRect({ x: s.a.x, y: s.a.y, w: s.b.x - s.a.x, h: s.b.y - s.a.y });
    case "pen":
    case "highlighter": {
      const xs = s.points.map((p) => p.x);
      const ys = s.points.map((p) => p.y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    case "text":
      return textBounds(s, measure);
  }
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function inside(p: Point, r: Rect, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

/** True when `p` touches the shape. Outlines are hit on their line, filled things anywhere inside. */
export function hitTest(s: Shape, p: Point, tolerance: number, measure: MeasureText): boolean {
  const tol = tolerance + s.width / 2;
  switch (s.kind) {
    case "rect": {
      const r = normalizeRect(s);
      if (!inside(p, r, tol)) return false;
      // Small boxes are easier to grab anywhere inside.
      if (r.w < tol * 4 || r.h < tol * 4) return true;
      return !inside({ x: p.x, y: p.y }, { x: r.x + tol, y: r.y + tol, w: r.w - 2 * tol, h: r.h - 2 * tol });
    }
    case "ellipse": {
      const r = normalizeRect(s);
      const rx = r.w / 2;
      const ry = r.h / 2;
      if (rx < tol * 2 || ry < tol * 2) return inside(p, r, tol);
      const cx = r.x + rx;
      const cy = r.y + ry;
      const d = Math.hypot((p.x - cx) / rx, (p.y - cy) / ry);
      return Math.abs(d - 1) * Math.min(rx, ry) <= tol;
    }
    case "arrow":
    case "line":
      return distToSegment(p, s.a, s.b) <= tol;
    case "pen":
    case "highlighter": {
      const t = s.kind === "highlighter" ? tolerance + (s.width * HIGHLIGHTER_SCALE) / 2 : tol;
      if (s.points.length === 1) return Math.hypot(p.x - s.points[0].x, p.y - s.points[0].y) <= t;
      for (let i = 1; i < s.points.length; i++) {
        if (distToSegment(p, s.points[i - 1], s.points[i]) <= t) return true;
      }
      return false;
    }
    case "text":
      return inside(p, textBounds(s, measure), tolerance / 2);
    case "image":
      return inside(p, normalizeRect(s));
  }
}

/** The topmost shape under `p`, or undefined. */
export function shapeAt(shapes: Shape[], p: Point, tolerance: number, measure: MeasureText): Shape | undefined {
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (hitTest(shapes[i], p, tolerance, measure)) return shapes[i];
  }
  return undefined;
}

export function translate<S extends Shape>(s: S, dx: number, dy: number): S {
  switch (s.kind) {
    case "arrow":
    case "line":
      return { ...s, a: { x: s.a.x + dx, y: s.a.y + dy }, b: { x: s.b.x + dx, y: s.b.y + dy } };
    case "pen":
    case "highlighter":
      return { ...s, points: s.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) };
    default:
      return { ...s, x: (s as Rect).x + dx, y: (s as Rect).y + dy };
  }
}

/** Shift-drag: boxes become squares/circles, segments snap to 45° steps. */
export function constrain(kind: ShapeKind, start: Point, end: Point): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (kind === "rect" || kind === "ellipse") {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x: start.x + Math.sign(dx || 1) * size, y: start.y + Math.sign(dy || 1) * size };
  }
  if (kind === "arrow" || kind === "line") {
    const len = Math.hypot(dx, dy);
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    return { x: start.x + Math.cos(angle) * len, y: start.y + Math.sin(angle) * len };
  }
  return end;
}

/** A drawn shape too small to mean anything (a stray click). */
export function isDegenerate(s: Shape): boolean {
  switch (s.kind) {
    case "rect":
    case "ellipse":
      return Math.abs(s.w) < 3 && Math.abs(s.h) < 3;
    case "arrow":
    case "line":
      return Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) < 3;
    case "text":
      return s.text.trim() === "";
    default:
      return false;
  }
}

/** Relative luminance 0..1 of a #rrggbb colour. */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

// ---------------------------------------------------------------- drawing

function strokePath(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
  } else {
    // Quadratic curves through midpoints give a smooth freehand line.
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) / 2;
      const my = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}

function drawArrow(ctx: CanvasRenderingContext2D, s: SegmentShape) {
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return;
  const ux = dx / len;
  const uy = dy / len;
  const head = Math.min(Math.max(14, s.width * 4), len * 0.6);
  const half = head * 0.55;
  const baseX = s.b.x - ux * head;
  const baseY = s.b.y - uy * head;
  // Shaft stops inside the head so the round cap never pokes past the tip.
  ctx.beginPath();
  ctx.moveTo(s.a.x, s.a.y);
  ctx.lineTo(baseX + ux * head * 0.3, baseY + uy * head * 0.3);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(s.b.x, s.b.y);
  ctx.lineTo(baseX - uy * half, baseY + ux * half);
  ctx.lineTo(baseX + uy * half, baseY - ux * half);
  ctx.closePath();
  ctx.fill();
}

export function drawShape(
  ctx: CanvasRenderingContext2D,
  s: Shape,
  images: Map<string, HTMLImageElement>,
): void {
  ctx.save();
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = s.width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  switch (s.kind) {
    case "rect": {
      const r = normalizeRect(s);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      break;
    }
    case "ellipse": {
      const r = normalizeRect(s);
      ctx.beginPath();
      ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case "line":
      strokePath(ctx, [s.a, s.b]);
      break;
    case "arrow":
      drawArrow(ctx, s);
      break;
    case "highlighter":
    case "pen":
      if (s.kind === "highlighter") {
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = s.width * HIGHLIGHTER_SCALE;
      }
      if (s.points.length === 1) {
        ctx.beginPath();
        ctx.arc(s.points[0].x, s.points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
        ctx.fill();
      } else if (s.points.length > 1) {
        strokePath(ctx, s.points);
      }
      break;
    case "text": {
      ctx.font = textFont(s.size);
      ctx.textBaseline = "top";
      // A thin contrasting outline keeps text readable on any screenshot.
      ctx.strokeStyle = luminance(s.color) > 0.5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.95)";
      ctx.lineWidth = Math.max(2, s.size / 7);
      s.text.split("\n").forEach((line, i) => {
        const y = s.y + i * s.size * TEXT_LINE_HEIGHT + s.size * 0.1;
        ctx.strokeText(line, s.x, y);
        ctx.fillText(line, s.x, y);
      });
      break;
    }
    case "image": {
      const img = images.get(s.src);
      if (img && img.complete) ctx.drawImage(img, s.x, s.y, s.w, s.h);
      break;
    }
  }
  ctx.restore();
}
