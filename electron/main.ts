import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  app,
  BrowserWindow,
  clipboard,
  ClipboardItem,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  Tray,
} from "electron";
import type { CaptureMode, OverlayInit, SelectionRect } from "../src/shared/api";
import { captureDisplayUnderCursor, cropSelection, type ScreenShot } from "./capture";

const DEV_URL = process.env.VITE_DEV_SERVER_URL;
const SHORTCUT = "CommandOrControl+Shift+X";
const smokeArg = process.argv.find((a) => a.startsWith("--smoke="));
const SMOKE_DIR = smokeArg ? smokeArg.slice("--smoke=".length) : null;
const NAME = app.isPackaged ? "Snapmark" : "Snapmark Dev";

// A run from source gets its own profile, single-instance lock and taskbar identity,
// so it can run beside the installed Snapmark instead of handing off to it.
if (!app.isPackaged) app.setPath("userData", join(app.getPath("appData"), NAME));

let editor: BrowserWindow | null = null;
let overlay: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let shortcutLabel = "";
/** The frozen screen the region picker is showing. */
let pending: { shot: ScreenShot; editorWasVisible: boolean } | null = null;
let capturing = false;

function asset(...parts: string[]): string {
  return join(app.getAppPath(), ...parts);
}

function loadPage(win: BrowserWindow, page: "editor" | "overlay") {
  if (DEV_URL) void win.loadURL(`${DEV_URL}/${page}/index.html`);
  else void win.loadFile(asset("dist", "renderer", page, "index.html"));
}

const webPreferences = {
  preload: join(__dirname, "preload.js"),
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
};

function createEditor(show: boolean): BrowserWindow {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 640,
    minHeight: 420,
    show: false,
    title: "Snapmark",
    icon: asset("build", "icon.png"),
    backgroundColor: "#080b1a",
    // The top bar doubles as the title bar; the native window buttons are drawn over its right end.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#070a17", symbolColor: "#b2b8de", height: 56 },
    autoHideMenuBar: true,
    webPreferences,
  });
  win.removeMenu();
  loadPage(win, "editor");
  if (show) win.once("ready-to-show", () => win.show());
  // Closing the window keeps Snapmark in the tray so the shortcut still works.
  win.on("close", (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.on("closed", () => {
    editor = null;
  });
  return win;
}

function showEditor() {
  if (!editor) editor = createEditor(false);
  if (editor.isMinimized()) editor.restore();
  editor.show();
  editor.focus();
}

function sendToEditor(png: Buffer) {
  if (!editor) editor = createEditor(false);
  const win = editor;
  const deliver = () => {
    win.webContents.send("editor:load", new Uint8Array(png));
    showEditor();
  };
  if (win.webContents.isLoading()) win.webContents.once("did-finish-load", deliver);
  else deliver();
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function startCapture(mode: CaptureMode) {
  if (capturing || overlay) return;
  capturing = true;
  const editorWasVisible = !!editor?.isVisible() && !editor.isMinimized();
  try {
    if (editorWasVisible) {
      editor!.hide();
      await wait(250); // let the window fade out before grabbing the screen
    }
    const shot = await captureDisplayUnderCursor();
    if (mode === "screen") {
      sendToEditor(shot.image.toPNG());
      return;
    }
    pending = { shot, editorWasVisible };
    openOverlay(shot);
  } catch (err) {
    console.error(err);
    dialog.showErrorBox("Snapmark", `Could not capture the screen: ${(err as Error).message}`);
    if (editorWasVisible) showEditor();
  } finally {
    capturing = false;
  }
}

function openOverlay(shot: ScreenShot) {
  const { bounds } = shot.display;
  const win = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    enableLargerThanScreen: true,
    hasShadow: false,
    backgroundColor: "#000000",
    webPreferences,
  });
  win.setAlwaysOnTop(true, "screen-saver");
  win.setBounds(bounds); // re-apply: Windows can resize a window created on a monitor with another DPI
  overlay = win;
  win.on("closed", () => {
    if (overlay === win) overlay = null;
  });
  win.on("blur", () => {
    // Clicking another app (or Alt+Tab) cancels the selection.
    if (overlay === win && !SMOKE_DIR) cancelOverlay();
  });
  win.webContents.once("did-finish-load", () => {
    const size = shot.image.getSize();
    const init: OverlayInit = {
      image: new Uint8Array(shot.image.toJPEG(92)),
      width: size.width,
      height: size.height,
    };
    win.webContents.send("overlay:init", init);
  });
  loadPage(win, "overlay");
}

function closeOverlay() {
  const win = overlay;
  overlay = null;
  win?.destroy();
}

function cancelOverlay() {
  const wasVisible = pending?.editorWasVisible;
  pending = null;
  closeOverlay();
  if (wasVisible) showEditor();
}

ipcMain.on("capture:start", (_e, mode: CaptureMode) => void startCapture(mode));

ipcMain.on("overlay:ready", () => {
  if (!overlay) return;
  overlay.show();
  overlay.focus();
  if (SMOKE_DIR) void smokeOverlay();
});

ipcMain.on("overlay:select", (_e, rect: SelectionRect) => selectRegion(rect));

function selectRegion(rect: SelectionRect) {
  const p = pending;
  pending = null;
  closeOverlay();
  if (!p) return;
  const cropped = cropSelection(p.shot, rect);
  if (cropped) sendToEditor(cropped.toPNG());
  else if (p.editorWasVisible) showEditor();
}

ipcMain.on("overlay:cancel", () => cancelOverlay());

async function writeClipboardImage(png: Uint8Array) {
  await clipboard.write([new ClipboardItem({ "image/png": new Blob([png as BlobPart], { type: "image/png" }) })]);
}

/** The clipboard's image as PNG bytes, or null when it holds no image. */
async function readClipboardImage(): Promise<Uint8Array | null> {
  for (const item of await clipboard.read()) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (!type) continue;
    const blob = (await item.getType(type)) as Blob;
    const bytes = Buffer.from(await blob.arrayBuffer());
    if (type === "image/png") return new Uint8Array(bytes);
    const img = nativeImage.createFromBuffer(bytes);
    if (!img.isEmpty()) return new Uint8Array(img.toPNG());
  }
  return null;
}

ipcMain.handle("clipboard:write-image", (_e, png: Uint8Array) => writeClipboardImage(png));
ipcMain.handle("clipboard:read-image", () => readClipboardImage());

function timestamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}`;
}

ipcMain.handle("file:save", async (_e, png: Uint8Array) => {
  const opts = {
    title: "Save screenshot",
    defaultPath: join(app.getPath("pictures"), `Snapmark ${timestamp()}.png`),
    filters: [{ name: "PNG image", extensions: ["png"] }],
  };
  const result = editor ? await dialog.showSaveDialog(editor, opts) : await dialog.showSaveDialog(opts);
  if (result.canceled || !result.filePath) return null;
  writeFileSync(result.filePath, Buffer.from(png));
  return result.filePath;
});

ipcMain.handle("file:open", async () => {
  const opts = {
    title: "Open image",
    properties: ["openFile" as const],
    filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "bmp", "gif", "webp"] }],
  };
  const result = editor ? await dialog.showOpenDialog(editor, opts) : await dialog.showOpenDialog(opts);
  if (result.canceled || result.filePaths.length === 0) return null;
  const img = nativeImage.createFromBuffer(readFileSync(result.filePaths[0]));
  return img.isEmpty() ? null : new Uint8Array(img.toPNG());
});

ipcMain.handle("app:shortcut", () => shortcutLabel);

function createTray() {
  const icon = nativeImage.createFromPath(asset("build", "tray.png"));
  tray = new Tray(icon);
  tray.setToolTip(`${NAME}: ${shortcutLabel || "click"} to capture`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Capture region", accelerator: SHORTCUT, click: () => void startCapture("region") },
      { label: "Capture full screen", click: () => void startCapture("screen") },
      { type: "separator" },
      { label: "Open editor", click: showEditor },
      { type: "separator" },
      { label: "Quit Snapmark", click: () => app.quit() },
    ]),
  );
  tray.on("click", () => void startCapture("region"));
}

// ------------------------------------------------------------------ smoke test
// `npm run smoke`: captures a region through the real overlay, annotates it in the
// editor, copies it, and writes the results to out/smoke/ so a build can be checked
// without clicking.

let smokeShot: Buffer | null = null;

async function smokeOverlay() {
  if (!overlay || !pending || !SMOKE_DIR) return;
  await wait(300);
  const page = await overlay.webContents.capturePage();
  writeFileSync(join(SMOKE_DIR, "overlay.png"), page.toPNG());
  const rect = { x: 80, y: 80, width: 640, height: 400 };
  const crop = cropSelection(pending.shot, rect);
  smokeShot = crop ? crop.toPNG() : null;
  if (smokeShot) writeFileSync(join(SMOKE_DIR, "capture.png"), smokeShot);
  selectRegion(rect);
  editor?.webContents.send("editor:smoke");
}

ipcMain.on("smoke:result", async (_e, png: Uint8Array) => {
  if (!SMOKE_DIR) return;
  writeFileSync(join(SMOKE_DIR, "annotated.png"), Buffer.from(png));
  await wait(400);
  if (editor) writeFileSync(join(SMOKE_DIR, "editor.png"), (await editor.webContents.capturePage()).toPNG());
  const clipPng = await readClipboardImage();
  const clip = clipPng ? nativeImage.createFromBuffer(Buffer.from(clipPng)) : null;
  const annotated = nativeImage.createFromBuffer(Buffer.from(png)).getSize();
  const report = {
    capture: smokeShot ? nativeImage.createFromBuffer(smokeShot).getSize() : null,
    annotated,
    clipboard: clip && !clip.isEmpty() ? clip.getSize() : null,
    shortcut: shortcutLabel || null,
  };
  writeFileSync(join(SMOKE_DIR, "report.json"), JSON.stringify(report, null, 2));
  console.log("smoke:", JSON.stringify(report));
  if (!report.clipboard) console.warn("smoke: the clipboard could not be read back (blocked in some sandboxes)");
  quitting = true;
  app.exit(report.capture ? 0 : 1);
});

// ------------------------------------------------------------------ lifecycle

if (!SMOKE_DIR && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", showEditor);

  app.whenReady().then(() => {
    if (process.platform === "win32") app.setAppUserModelId(app.isPackaged ? "dev.snapmark.app" : "dev.snapmark.app.dev");
    shortcutLabel = globalShortcut.register(SHORTCUT, () => void startCapture("region"))
      ? "Ctrl+Shift+X"
      : "";
    createTray();
    editor = createEditor(!SMOKE_DIR);
    if (SMOKE_DIR) {
      mkdirSync(SMOKE_DIR, { recursive: true });
      setTimeout(() => {
        console.error("smoke: timed out");
        app.exit(2);
      }, 30000);
      editor.webContents.once("did-finish-load", () => void startCapture("region"));
    }
  });

  app.on("before-quit", () => {
    quitting = true;
  });
  app.on("will-quit", () => globalShortcut.unregisterAll());
  // Stay alive in the tray when every window is closed.
  app.on("window-all-closed", () => {});
}
