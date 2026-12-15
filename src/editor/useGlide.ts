import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

type Box = { x: number; y: number; w: number; h: number };

/**
 * Style for a highlight that sits on the container's active item (`${selector}.active`) and
 * glides to the next one when the selection changes, like an iOS segmented control, instead
 * of the highlight jumping. The container must be the items' offsetParent (positioned).
 */
export function useGlide(container: RefObject<HTMLElement | null>, selector: string, key: unknown): CSSProperties {
  const [box, setBox] = useState<Box | null>(null);
  const last = useRef<Box | null>(null);
  const placed = useRef(false);

  useLayoutEffect(() => {
    const el = container.current?.querySelector<HTMLElement>(`${selector}.active`);
    setBox(el ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : null);
  }, [container, selector, key]);
  useEffect(() => {
    if (box) placed.current = true;
  }, [box]);

  if (box) last.current = box;
  const b = last.current;
  if (!b) return { opacity: 0 };
  // The first placement lands without animating; every later move glides.
  const transition = placed.current ? undefined : "none";
  return {
    width: b.w,
    height: b.h,
    transform: `translate(${b.x}px, ${b.y}px)`,
    opacity: box ? 1 : 0,
    transition,
  };
}
