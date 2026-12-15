# Snapmark

A small Windows screenshot tool: capture a region of the screen, mark it up with arrows, boxes,
ellipses, lines, free-hand pen strokes, a highlighter and text, then copy the result straight to
the clipboard (or save it as a PNG).

Built with Electron, React and TypeScript.

## Use

```sh
npm install
npm start          # build and run
npm run dev        # run with hot reload for the editor UI
npm run dist       # build the Windows installer: release/Snapmark Setup <version>.exe
```

Run the installer once. It installs Snapmark for your user (no admin needed) and adds Start menu and
desktop shortcuts. The installer is unsigned, so Windows SmartScreen may warn the first time: choose
**More info → Run anyway**.

Snapmark sits in the system tray. Closing the editor window keeps it running; quit from the tray menu.

| Action | How |
| --- | --- |
| Capture a region | **Ctrl+Shift+X** anywhere, left-click the tray icon, or **Capture** in the editor |
| Capture the whole screen | Click once in the capture overlay (or press Enter), or the screen button in the editor |
| Cancel a capture | Esc or right-click |
| Copy the marked-up image | **Ctrl+C** or **Copy** |
| Save as PNG | **Ctrl+S** |
| Paste an image | **Ctrl+V**: into an empty editor it becomes the picture; otherwise it is added on top as a movable image. **Ctrl+Shift+V** replaces the picture. |
| Open a file | **Ctrl+O** |
| Undo / redo | **Ctrl+Z** / **Ctrl+Y** (or Ctrl+Shift+Z) |
| Delete the selected mark | Delete |
| Nudge the selected mark | Arrow keys (Shift: 10 px) |
| Zoom | Ctrl+mouse wheel, **Ctrl+0** fit, **Ctrl+1** actual size |

### Tools

| Key | Tool |
| --- | --- |
| V | Select and move. Click a mark to select it, drag to move it, double-click text to edit it. Picking a colour or thickness changes the selected mark. |
| A | Arrow |
| R | Rectangle (Shift: square) |
| E | Ellipse (Shift: circle) |
| L | Line (Shift: 45° steps) |
| P | Pen: free lines |
| H | Highlighter |
| T | Text. Enter finishes; Shift+Enter starts a new line. |

Marks stay editable until you copy or save; the copied image is flattened.

## Develop

```sh
npm run typecheck   # TypeScript
npm test            # unit tests (shape geometry, hit testing)
npm run smoke       # real capture → region pick → annotate → copy; writes out/smoke/
npm run icon        # redraw build/icon.png and build/tray.png
```

`npm run smoke` grabs the screen under the mouse, picks a region through the real overlay, draws one of
every mark, copies it, and writes `overlay.png`, `capture.png`, `annotated.png`, `editor.png` and
`report.json` to `out/smoke/`.

### Layout

- `electron/main.ts`: tray, global shortcut, capture flow, clipboard, file dialogs.
- `electron/capture.ts`: grabs the display under the cursor at native resolution and crops selections.
- `electron/preload.ts`: the `window.snapmark` bridge (`src/shared/api.ts`).
- `src/overlay/`: the full-screen region picker shown over a frozen copy of the screen.
- `src/editor/`: the annotation editor.
- `src/shared/shapes.ts`: the mark model: drawing, hit testing, moving, constraints.

## Roadmap

- Crop and resize the picture; resize handles on marks
- Numbered step badges, blur/pixelate for hiding private details, callouts
- Capture a single window; select across several monitors
- Configurable shortcut; start with Windows
