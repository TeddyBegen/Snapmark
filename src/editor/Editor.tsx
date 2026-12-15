import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  bounds,
  constrain,
  drawShape,
  isDegenerate,
  newId,
  normalizeRect,
  shapeAt,
  textFont,
  textSizeFor,
  translate,
  TEXT_LINE_HEIGHT,
  type ImageShape,
  type MeasureText,
  type Point,
  type Shape,
  type TextShape,
  type Tool,
} from "../shared/shapes";
import { useGlide } from "./useGlide";
import { Icon } from "./icons";
import { smokeShapes } from "./smoke";

interface BaseImage {
  src: string;
  w: number;
  h: number;
}

interface Doc {
  base: BaseImage | null;
  shapes: Shape[];
}

interface History {
  past: Doc[];
  present: Doc;
  future: Doc[];
}

type Interaction =
  | { type: "draw"; start: Point; shape: Shape }
  | { type: "move"; id: string; origin: Point; original: Shape; moved: boolean; shape: Shape }
  | null;

interface Editing {
  shape: TextShape;
  isNew: boolean;
}

// Apple's system colours: vivid enough to read on any screenshot.
const COLORS = ["#ff3b30", "#ff9500", "#ffcc00", "#34c759", "#007aff", "#af52de", "#1c1c1e", "#ffffff"];
const WIDTHS = [2, 4, 6, 10];
const HISTORY_LIMIT = 100;

const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: "select", label: "Select and move", key: "V" },
  { id: "arrow", label: "Arrow", key: "A" },
  { id: "rect", label: "Rectangle", key: "R" },
  { id: "ellipse", label: "Ellipse", key: "E" },
  { id: "line", label: "Line", key: "L" },
  { id: "pen", label: "Pen (free line)", key: "P" },
  { id: "highlighter", label: "Highlighter", key: "H" },
  { id: "text", label: "Text", key: "T" },
];

const measureCtx = document.createElement("canvas").getContext("2d")!;
const measure: MeasureText = (text, font) => {
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
};

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read the image"));
    img.src = src;
  });
}

function renderDoc(
  ctx: CanvasRenderingContext2D,
  doc: Doc,
  images: Map<string, HTMLImageElement>,
  opts: { override?: Shape | null; draft?: Shape | null; hideId?: string } = {},
) {
  const { base } = doc;
  if (!base) return;
  ctx.clearRect(0, 0, base.w, base.h);
  const img = images.get(base.src);
  if (img) ctx.drawImage(img, 0, 0, base.w, base.h);
  for (const s of doc.shapes) {
    if (s.id === opts.hideId) continue;
    drawShape(ctx, opts.override && opts.override.id === s.id ? opts.override : s, images);
  }
  if (opts.draft) drawShape(ctx, opts.draft, images);
}

async function flatten(doc: Doc, images: Map<string, HTMLImageElement>): Promise<Uint8Array> {
  const { base } = doc;
  if (!base) throw new Error("Nothing to export");
  const canvas = document.createElement("canvas");
  canvas.width = base.w;
  canvas.height = base.h;
  renderDoc(canvas.getContext("2d")!, doc, images);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  if (!blob) throw new Error("Could not encode the image");
  return new Uint8Array(await blob.arrayBuffer());
}

export function Editor() {
  const [history, setHistory] = useState<History>({ past: [], present: { base: null, shapes: [] }, future: [] });
  const doc = history.present;
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(4);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [override, setOverride] = useState<Shape | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [hoverMove, setHoverMove] = useState(false);
  const [zoom, setZoom] = useState<"fit" | number>("fit");
  const [avail, setAvail] = useState({ w: 800, h: 600 });
  const [toast, setToast] = useState<string | null>(null);
  const [toastOut, setToastOut] = useState(false);
  const [shortcut, setShortcut] = useState("");
  const [imagesTick, setImagesTick] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const interaction = useRef<Interaction>(null);
  const editingRef = useRef<Editing | null>(null);
  editingRef.current = editing;
  const docRef = useRef(doc);
  docRef.current = doc;
  const toastTimers = useRef<number[]>([]);
  const toolsRef = useRef<HTMLElement>(null);
  const styleRef = useRef<HTMLDivElement>(null);

  const dpr = window.devicePixelRatio || 1;
  const base = doc.base;
  const fitScale = base ? Math.min((avail.w - 160) / base.w, (avail.h - 64) / base.h, 1 / dpr) : 1;
  const viewScale = zoom === "fit" ? Math.max(fitScale, 0.02) : zoom;
  const selected = doc.shapes.find((s) => s.id === selectedId) ?? null;

  const showToast = useCallback((msg: string) => {
    toastTimers.current.forEach(window.clearTimeout);
    setToast(msg);
    setToastOut(false);
    // Fade out first, then unmount once the exit animation has played.
    toastTimers.current = [
      window.setTimeout(() => setToastOut(true), 1800),
      window.setTimeout(() => setToast(null), 2000),
    ];
  }, []);

  const commit = useCallback((next: Doc) => {
    docRef.current = next;
    setHistory((h) => ({ past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] }));
  }, []);

  const undo = () => {
    setHistory((h) =>
      h.past.length === 0
        ? h
        : { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] },
    );
    setSelectedId(null);
  };

  const redo = () => {
    setHistory((h) =>
      h.future.length === 0
        ? h
        : { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) },
    );
    setSelectedId(null);
  };

  async function imageFromPng(png: Uint8Array): Promise<BaseImage> {
    const src = URL.createObjectURL(new Blob([png as BlobPart], { type: "image/png" }));
    const img = await loadImageElement(src);
    images.current.set(src, img);
    return { src, w: img.naturalWidth, h: img.naturalHeight };
  }

  async function setBaseFromPng(png: Uint8Array) {
    const img = await imageFromPng(png);
    commit({ base: img, shapes: [] });
    setSelectedId(null);
    setEditing(null);
    setZoom("fit");
  }

  // ------------------------------------------------------------ main process events

  useEffect(() => window.snapmark.onLoadImage((png) => void setBaseFromPng(png)), []);
  useEffect(() => {
    void window.snapmark.shortcut().then(setShortcut);
  }, []);

  useEffect(
    () =>
      window.snapmark.onSmoke(async () => {
        for (let i = 0; i < 100 && !docRef.current.base; i++) await new Promise((r) => setTimeout(r, 50));
        const current = docRef.current;
        if (!current.base) return;
        const next = { ...current, shapes: [...current.shapes, ...smokeShapes(current.base.w, current.base.h)] };
        commit(next);
        const png = await flatten(next, images.current);
        await window.snapmark.copyImage(png);
        window.snapmark.smokeResult(png);
      }),
    [commit],
  );

  // ------------------------------------------------------------ layout

  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !docRef.current.base) return;
      e.preventDefault();
      setZoom((z) => {
        const current = z === "fit" ? viewScaleRef.current : z;
        return Math.min(8, Math.max(0.05, current * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  const viewScaleRef = useRef(viewScale);
  viewScaleRef.current = viewScale;

  // ------------------------------------------------------------ rendering

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !base) return;
    if (canvas.width !== base.w) canvas.width = base.w;
    if (canvas.height !== base.h) canvas.height = base.h;
    const ctx = canvas.getContext("2d")!;
    renderDoc(ctx, doc, images.current, { override, draft, hideId: editing?.shape.id });
    const sel = override && override.id === selectedId ? override : selected;
    if (sel && !editing) {
      const r = bounds(sel, measure);
      const pad = sel.width / 2 + 5 / viewScale;
      ctx.save();
      ctx.lineWidth = 1.5 / viewScale;
      ctx.strokeStyle = "rgba(6,9,20,0.85)"; // dark under the cyan dashes, so it reads on light and dark pictures
      ctx.strokeRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
      ctx.setLineDash([5 / viewScale, 4 / viewScale]);
      ctx.strokeStyle = "#9be7ff"; // the cyan selection line, as in the capture overlay
      ctx.strokeRect(r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
      ctx.restore();
    }
  }, [doc, base, override, draft, selected, selectedId, editing, viewScale, imagesTick]);

  // ------------------------------------------------------------ actions

  /** Ends text editing; returns the document that includes the text. */
  function commitText(): Doc {
    const ed = editingRef.current;
    const current = docRef.current;
    if (!ed) return current;
    editingRef.current = null; // blur can fire again while the textarea unmounts
    setEditing(null);
    const text = textRef.current?.value ?? ed.shape.text;
    const shape = { ...ed.shape, text };
    let shapes = current.shapes;
    if (isDegenerate(shape)) {
      if (ed.isNew) return current;
      shapes = shapes.filter((s) => s.id !== shape.id);
    } else if (ed.isNew) {
      shapes = [...shapes, shape];
    } else {
      const old = shapes.find((s) => s.id === shape.id) as TextShape | undefined;
      if (old && old.text === shape.text && old.color === shape.color && old.size === shape.size) return current;
      shapes = shapes.map((s) => (s.id === shape.id ? shape : s));
    }
    const next = { ...current, shapes };
    commit(next);
    return next;
  }

  async function copy() {
    const current = commitText();
    if (!current.base) return;
    await window.snapmark.copyImage(await flatten(current, images.current));
    showToast("Copied to clipboard");
  }

  async function save() {
    const current = commitText();
    if (!current.base) return;
    const path = await window.snapmark.saveImage(await flatten(current, images.current));
    if (path) showToast(`Saved ${path.split(/[\\/]/).pop()}`);
  }

  async function open() {
    const png = await window.snapmark.openImage();
    if (png) await setBaseFromPng(png);
  }

  /** Pastes a clipboard image: into an empty editor (or with `replace`) as the picture, otherwise on top of it. */
  async function paste(replace = false) {
    const png = await window.snapmark.readClipboardImage();
    if (!png) {
      showToast("No image on the clipboard");
      return;
    }
    const current = commitText();
    if (!current.base || replace) {
      await setBaseFromPng(png);
      return;
    }
    const img = await imageFromPng(png);
    const b = current.base;
    const k = Math.min(1, (b.w * 0.8) / img.w, (b.h * 0.8) / img.h);
    const w = Math.round(img.w * k);
    const h = Math.round(img.h * k);
    const shape: ImageShape = {
      id: newId(),
      kind: "image",
      src: img.src,
      x: Math.round((b.w - w) / 2),
      y: Math.round((b.h - h) / 2),
      w,
      h,
      color: color,
      width: 0,
    };
    commit({ ...current, shapes: [...current.shapes, shape] });
    setImagesTick((t) => t + 1);
    setTool("select");
    setSelectedId(shape.id);
  }

  function deleteSelected() {
    if (!selectedId) return;
    commit({ ...docRef.current, shapes: docRef.current.shapes.filter((s) => s.id !== selectedId) });
    setSelectedId(null);
  }

  function updateSelected(patch: Partial<Shape>) {
    if (editing) {
      const next = { ...editing, shape: { ...editing.shape, ...(patch as Partial<TextShape>) } };
      editingRef.current = next;
      setEditing(next);
      return;
    }
    if (!selected || selected.kind === "image") return;
    commit({
      ...docRef.current,
      shapes: docRef.current.shapes.map((s) => (s.id === selected.id ? ({ ...s, ...patch } as Shape) : s)),
    });
  }

  function pickColor(c: string) {
    setColor(c);
    updateSelected({ color: c });
  }

  function pickWidth(w: number) {
    setWidth(w);
    const target = editing?.shape ?? selected;
    if (target?.kind === "text") updateSelected({ size: textSizeFor(w) } as Partial<TextShape>);
    else updateSelected({ width: w });
  }

  function chooseTool(t: Tool) {
    commitText();
    setTool(t);
    if (t !== "select") setSelectedId(null);
  }

  function startEditingText(shape: TextShape, isNew: boolean) {
    setSelectedId(null);
    editingRef.current = { shape, isNew };
    setEditing({ shape, isNew });
    requestAnimationFrame(() => {
      const el = textRef.current;
      if (!el) return;
      el.value = shape.text;
      el.focus();
      el.select();
    });
  }

  // ------------------------------------------------------------ pointer input

  function toImage(e: React.PointerEvent | React.MouseEvent): Point {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * base!.w,
      y: ((e.clientY - rect.top) / rect.height) * base!.h,
    };
  }

  const tolerance = 6 / viewScale;

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!base || e.button !== 0) return;
    if (editing) {
      commitText();
      return;
    }
    const p = toImage(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    if (tool === "select") {
      const hit = shapeAt(doc.shapes, p, tolerance, measure);
      setSelectedId(hit?.id ?? null);
      if (hit) interaction.current = { type: "move", id: hit.id, origin: p, original: hit, moved: false, shape: hit };
      return;
    }

    if (tool === "text") {
      const hit = shapeAt(doc.shapes, p, tolerance, measure);
      if (hit?.kind === "text") {
        startEditingText(hit, false);
      } else {
        const size = textSizeFor(width);
        startEditingText(
          { id: newId(), kind: "text", x: p.x, y: p.y - (size * TEXT_LINE_HEIGHT) / 2, text: "", size, color, width: 0 },
          true,
        );
      }
      return;
    }

    const common = { id: newId(), color, width };
    let shape: Shape;
    if (tool === "rect" || tool === "ellipse") shape = { ...common, kind: tool, x: p.x, y: p.y, w: 0, h: 0 };
    else if (tool === "arrow" || tool === "line") shape = { ...common, kind: tool, a: p, b: p };
    else shape = { ...common, kind: tool, points: [p] };
    interaction.current = { type: "draw", start: p, shape };
    setDraft(shape);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!base) return;
    const p = toImage(e);
    const it = interaction.current;
    if (!it) {
      if (tool === "select") setHoverMove(!!shapeAt(doc.shapes, p, tolerance, measure));
      return;
    }
    if (it.type === "move") {
      const dx = p.x - it.origin.x;
      const dy = p.y - it.origin.y;
      if (!it.moved && Math.hypot(dx, dy) < 2 / viewScale) return;
      it.moved = true;
      it.shape = translate(it.original, dx, dy);
      setOverride(it.shape);
      return;
    }
    const next = extendDraft(it.shape, it.start, p, e.shiftKey);
    if (next !== it.shape) {
      it.shape = next;
      setDraft(next);
    }
  }

  function extendDraft(d: Shape, start: Point, p: Point, shift: boolean): Shape {
    switch (d.kind) {
      case "rect":
      case "ellipse": {
        const end = shift ? constrain(d.kind, start, p) : p;
        return { ...d, w: end.x - start.x, h: end.y - start.y };
      }
      case "arrow":
      case "line":
        return { ...d, b: shift ? constrain(d.kind, start, p) : p };
      case "pen":
      case "highlighter": {
        const last = d.points[d.points.length - 1];
        if (Math.hypot(p.x - last.x, p.y - last.y) < 1.5 / viewScale) return d;
        return { ...d, points: [...d.points, p] };
      }
      default:
        return d;
    }
  }

  function onPointerUp() {
    const it = interaction.current;
    interaction.current = null;
    if (!it) return;
    if (it.type === "move") {
      if (it.moved) {
        commit({ ...docRef.current, shapes: docRef.current.shapes.map((s) => (s.id === it.id ? it.shape : s)) });
      }
      setOverride(null);
      return;
    }
    const d = it.shape;
    if (!isDegenerate(d)) {
      const shape = d.kind === "rect" || d.kind === "ellipse" ? { ...d, ...normalizeRect(d) } : d;
      commit({ ...docRef.current, shapes: [...docRef.current.shapes, shape] });
    }
    setDraft(null);
  }

  function onDoubleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!base || tool !== "select") return;
    const hit = shapeAt(doc.shapes, toImage(e), tolerance, measure);
    if (hit?.kind === "text") startEditingText(hit, false);
  }

  // ------------------------------------------------------------ keyboard

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
      const ctrl = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (typing) return;
      if (ctrl && key === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (ctrl && key === "y") {
        e.preventDefault();
        redo();
      } else if (ctrl && key === "c") {
        e.preventDefault();
        void copy();
      } else if (ctrl && key === "v") {
        e.preventDefault();
        void paste(e.shiftKey);
      } else if (ctrl && key === "s") {
        e.preventDefault();
        void save();
      } else if (ctrl && key === "o") {
        e.preventDefault();
        void open();
      } else if (ctrl && key === "0") {
        setZoom("fit");
      } else if (ctrl && key === "1") {
        setZoom(1 / dpr);
      } else if (key === "delete" || key === "backspace") {
        deleteSelected();
      } else if (key === "escape") {
        setSelectedId(null);
      } else if (selected && key.startsWith("arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
        const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
        commit({
          ...docRef.current,
          shapes: docRef.current.shapes.map((s) => (s.id === selected.id ? translate(s, dx, dy) : s)),
        });
      } else if (!ctrl && !e.altKey) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === key);
        if (t) chooseTool(t.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onTextKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      e.preventDefault();
      setEditing(null);
    } else if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      commitText();
    }
  }

  // ------------------------------------------------------------ view

  const canEditStyle = !!(editing || (selected && selected.kind !== "image"));
  const cursor = tool === "select" ? (hoverMove || override ? "move" : "default") : tool === "text" ? "text" : "crosshair";
  const toolGlide = useGlide(toolsRef, ".tool", tool);
  const swatchGlide = useGlide(styleRef, ".swatch", color);
  const widthGlide = useGlide(styleRef, ".width", width);
  const zoomLabel = `${Math.round(viewScale * dpr * 100)}%`;

  return (
    <div className="app">
      <header className="topbar">
        <div className="group">
          <button className="btn primary" onClick={() => window.snapmark.capture("region")} title={`Capture a region (${shortcut || "tray icon"})`}>
            <Icon name="region" /> Capture
          </button>
          <button className="btn icon" onClick={() => window.snapmark.capture("screen")} title="Capture the full screen">
            <Icon name="screen" />
          </button>
          <button className="btn icon" onClick={() => void open()} title="Open an image (Ctrl+O)">
            <Icon name="open" />
          </button>
          <button className="btn icon" onClick={() => void paste()} title="Paste an image (Ctrl+V; Ctrl+Shift+V replaces the picture)">
            <Icon name="paste" />
          </button>
        </div>

        <div
          ref={styleRef}
          className={`group style${canEditStyle ? " targeted" : ""}`}
          title={canEditStyle ? "Changes apply to the selected mark" : undefined}
          onMouseDown={(e) => {
            // Keep focus in the text box so a colour or size applies to the text being typed.
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
          }}
        >
          <span className="glide ring" style={swatchGlide} aria-hidden="true" />
          <span className="glide pill" style={widthGlide} aria-hidden="true" />
          {COLORS.map((c) => (
            <button
              key={c}
              className={`swatch${c === color ? " active" : ""}`}
              style={{ background: c }}
              onClick={() => pickColor(c)}
              aria-label={`Colour ${c}`}
            />
          ))}
          <label className={`swatch custom${COLORS.includes(color) ? "" : " active"}`} title="Custom colour">
            <input type="color" value={color} onChange={(e) => pickColor(e.target.value)} />
          </label>
          <span className="divider" />
          {WIDTHS.map((w) => (
            <button
              key={w}
              className={`width${w === width ? " active" : ""}`}
              onClick={() => pickWidth(w)}
              title={`Thickness ${w}`}
            >
              <span style={{ height: Math.max(2, w * 0.8), width: 18 }} />
            </button>
          ))}
        </div>

        <div className="group">
          <button className="btn icon" onClick={undo} disabled={history.past.length === 0} title="Undo (Ctrl+Z)">
            <Icon name="undo" />
          </button>
          <button className="btn icon" onClick={redo} disabled={history.future.length === 0} title="Redo (Ctrl+Y)">
            <Icon name="redo" />
          </button>
          <button className="btn icon" onClick={deleteSelected} disabled={!selectedId} title="Delete selected (Del)">
            <Icon name="trash" />
          </button>
          <span className="divider" />
          <button className="btn icon" onClick={() => void save()} disabled={!base} title="Save as PNG (Ctrl+S)">
            <Icon name="save" />
          </button>
          <button className="btn primary" onClick={() => void copy()} disabled={!base} title="Copy the marked-up image (Ctrl+C)">
            <Icon name="copy" /> Copy
          </button>
        </div>
      </header>

      <div className="body">
        <nav className="tools" aria-label="Tools" ref={toolsRef}>
          <span className="glide tile" style={toolGlide} aria-hidden="true" />
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={`tool${tool === t.id ? " active" : ""}`}
              onClick={() => chooseTool(t.id)}
              title={`${t.label} (${t.key})`}
              aria-pressed={tool === t.id}
            >
              <Icon name={t.id} size={22} />
            </button>
          ))}
        </nav>

        <main className="viewport" ref={viewportRef}>
          {base ? (
            <div className="stage" style={{ width: base.w * viewScale, height: base.h * viewScale }}>
              <canvas
                ref={canvasRef}
                style={{ width: base.w * viewScale, height: base.h * viewScale, cursor }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onDoubleClick={onDoubleClick}
              />
              {editing && (
                <textarea
                  ref={textRef}
                  className="text-edit"
                  defaultValue={editing.shape.text}
                  onKeyDown={onTextKey}
                  onBlur={() => commitText()}
                  spellCheck={false}
                  placeholder="Type…"
                  style={{
                    left: editing.shape.x * viewScale,
                    top: editing.shape.y * viewScale,
                    font: textFont(editing.shape.size * viewScale),
                    lineHeight: TEXT_LINE_HEIGHT,
                    color: editing.shape.color,
                  }}
                />
              )}
            </div>
          ) : (
            <div className="empty">
              <div className="glyph">
                <Icon name="region" size={32} />
              </div>
              <h1>Snapmark</h1>
              <p>
                Press <kbd>{shortcut || "Ctrl+Shift+X"}</kbd> anywhere to capture a region,
                <br />
                or paste an image with <kbd>Ctrl+V</kbd>.
              </p>
              <div className="empty-actions">
                <button className="btn primary" onClick={() => window.snapmark.capture("region")}>
                  <Icon name="region" /> Capture region
                </button>
                <button className="btn" onClick={() => void paste()}>
                  <Icon name="paste" /> Paste image
                </button>
                <button className="btn" onClick={() => void open()}>
                  <Icon name="open" /> Open file
                </button>
              </div>
            </div>
          )}
          {toast && (
            <div className={`toast${toastOut ? " out" : ""}`} role="status">
              {toast}
            </div>
          )}
        </main>
      </div>

      <footer className="statusbar">
        {base ? (
          <>
            <span>
              {base.w} × {base.h}px
            </span>
            <button className="link" onClick={() => setZoom("fit")} title="Fit to window (Ctrl+0)">
              {zoom === "fit" ? `Fit · ${zoomLabel}` : zoomLabel}
            </button>
            <button className="link" onClick={() => setZoom(1 / dpr)} title="Actual size (Ctrl+1)">
              100%
            </button>
            <span className="hint">
              {tool === "select"
                ? "Click a mark to select it, drag to move, double-click text to edit"
                : tool === "text"
                  ? "Click to place text · Enter to finish · Shift+Enter for a new line"
                  : "Drag to draw · hold Shift to straighten"}
            </span>
          </>
        ) : (
          <span className="hint">Snapmark keeps running in the tray when you close this window.</span>
        )}
      </footer>
    </div>
  );
}
