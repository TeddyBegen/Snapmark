import { describe, expect, it } from "vitest";
import {
  bounds,
  constrain,
  distToSegment,
  hitTest,
  isDegenerate,
  normalizeRect,
  shapeAt,
  translate,
  type Shape,
} from "../src/shared/shapes";

const measure = (text: string) => text.length * 10;
const base = { color: "#ff0000", width: 4 };

describe("geometry", () => {
  it("normalizes rectangles drawn up and to the left", () => {
    expect(normalizeRect({ x: 50, y: 40, w: -30, h: -20 })).toEqual({ x: 20, y: 20, w: 30, h: 20 });
  });

  it("measures distance to a segment, clamped at its ends", () => {
    expect(distToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distToSegment({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
  });

  it("snaps shift-drawn boxes to squares and segments to 45°", () => {
    expect(constrain("rect", { x: 0, y: 0 }, { x: 30, y: -10 })).toEqual({ x: 30, y: -30 });
    const p = constrain("line", { x: 0, y: 0 }, { x: 100, y: 8 });
    expect(p.x).toBeCloseTo(Math.hypot(100, 8));
    expect(p.y).toBeCloseTo(0);
  });
});

describe("hit testing", () => {
  const rect: Shape = { ...base, id: "r", kind: "rect", x: 0, y: 0, w: 200, h: 100 };
  const arrow: Shape = { ...base, id: "a", kind: "arrow", a: { x: 0, y: 0 }, b: { x: 100, y: 100 } };
  const pen: Shape = { ...base, id: "p", kind: "pen", points: [{ x: 0, y: 50 }, { x: 50, y: 50 }, { x: 100, y: 0 }] };
  const text: Shape = { ...base, id: "t", kind: "text", x: 10, y: 10, text: "hello", size: 20 };

  it("hits a rectangle's outline but not the middle of a large one", () => {
    expect(hitTest(rect, { x: 1, y: 50 }, 4, measure)).toBe(true);
    expect(hitTest(rect, { x: 100, y: 50 }, 4, measure)).toBe(false);
    expect(hitTest(rect, { x: 260, y: 50 }, 4, measure)).toBe(false);
  });

  it("hits arrows and free lines near their path", () => {
    expect(hitTest(arrow, { x: 52, y: 48 }, 4, measure)).toBe(true);
    expect(hitTest(arrow, { x: 80, y: 20 }, 4, measure)).toBe(false);
    expect(hitTest(pen, { x: 25, y: 53 }, 4, measure)).toBe(true);
    expect(hitTest(pen, { x: 25, y: 80 }, 4, measure)).toBe(false);
  });

  it("hits text anywhere in its box", () => {
    expect(hitTest(text, { x: 40, y: 20 }, 4, measure)).toBe(true);
    expect(hitTest(text, { x: 90, y: 20 }, 4, measure)).toBe(false);
  });

  it("picks the topmost shape", () => {
    const top: Shape = { ...base, id: "top", kind: "line", a: { x: 0, y: 2 }, b: { x: 200, y: 2 } };
    expect(shapeAt([rect, top], { x: 50, y: 1 }, 4, measure)?.id).toBe("top");
    expect(shapeAt([rect, top], { x: 500, y: 500 }, 4, measure)).toBeUndefined();
  });
});

describe("editing", () => {
  it("moves every kind of shape", () => {
    const moved = translate({ ...base, id: "a", kind: "arrow", a: { x: 0, y: 0 }, b: { x: 10, y: 10 } }, 5, -5);
    expect(moved.a).toEqual({ x: 5, y: -5 });
    expect(moved.b).toEqual({ x: 15, y: 5 });
    const box = translate({ ...base, id: "r", kind: "rect", x: 1, y: 2, w: 3, h: 4 }, 10, 10);
    expect(bounds(box, measure)).toEqual({ x: 11, y: 12, w: 3, h: 4 });
  });

  it("drops stray clicks and empty text", () => {
    expect(isDegenerate({ ...base, id: "r", kind: "rect", x: 0, y: 0, w: 1, h: 2 })).toBe(true);
    expect(isDegenerate({ ...base, id: "t", kind: "text", x: 0, y: 0, text: "  ", size: 20 })).toBe(true);
    expect(isDegenerate({ ...base, id: "p", kind: "pen", points: [{ x: 0, y: 0 }] })).toBe(false);
  });
});
