import { newId, textSizeFor, type Shape } from "../shared/shapes";

/** One of every mark, laid out on a w×h picture, for `npm run smoke`. */
export function smokeShapes(w: number, h: number): Shape[] {
  const x = (f: number) => Math.round(w * f);
  const y = (f: number) => Math.round(h * f);
  const pen = Array.from({ length: 24 }, (_, i) => ({ x: x(0.1 + i * 0.015), y: y(0.75) + Math.sin(i / 2) * y(0.06) }));
  return [
    { id: newId(), kind: "rect", x: x(0.05), y: y(0.08), w: x(0.35), h: y(0.3), color: "#e5383b", width: 4 },
    { id: newId(), kind: "ellipse", x: x(0.55), y: y(0.1), w: x(0.35), h: y(0.3), color: "#3a86ff", width: 6 },
    { id: newId(), kind: "arrow", a: { x: x(0.5), y: y(0.6) }, b: { x: x(0.75), y: y(0.45) }, color: "#f77f00", width: 6 },
    { id: newId(), kind: "line", a: { x: x(0.05), y: y(0.5) }, b: { x: x(0.4), y: y(0.5) }, color: "#2ec27e", width: 4 },
    { id: newId(), kind: "pen", points: pen, color: "#9b5de5", width: 4 },
    {
      id: newId(),
      kind: "highlighter",
      points: [
        { x: x(0.55), y: y(0.85) },
        { x: x(0.95), y: y(0.85) },
      ],
      color: "#ffd60a",
      width: 6,
    },
    { id: newId(), kind: "text", x: x(0.55), y: y(0.65), text: "Snapmark", size: textSizeFor(6), color: "#e5383b", width: 0 },
  ];
}
