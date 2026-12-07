import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { SnapmarkApi } from "../src/shared/api";

function on<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, value: T) => cb(value);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: SnapmarkApi = {
  capture: (mode) => ipcRenderer.send("capture:start", mode),
  onLoadImage: (cb) => on("editor:load", cb),
  copyImage: (png) => ipcRenderer.invoke("clipboard:write-image", png),
  readClipboardImage: () => ipcRenderer.invoke("clipboard:read-image"),
  saveImage: (png) => ipcRenderer.invoke("file:save", png),
  openImage: () => ipcRenderer.invoke("file:open"),
  shortcut: () => ipcRenderer.invoke("app:shortcut"),
  onSmoke: (cb) => on("editor:smoke", cb),
  smokeResult: (png) => ipcRenderer.send("smoke:result", png),
  onOverlayInit: (cb) => on("overlay:init", cb),
  overlayReady: () => ipcRenderer.send("overlay:ready"),
  overlaySelect: (rect) => ipcRenderer.send("overlay:select", rect),
  overlayCancel: () => ipcRenderer.send("overlay:cancel"),
};

contextBridge.exposeInMainWorld("snapmark", api);
