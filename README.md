# Snapmark

A small Windows screenshot tool: capture a region of the screen, mark it up with arrows, boxes,
ellipses, lines, free-hand pen strokes, a highlighter and text, then copy the result straight to
the clipboard (or save it as a PNG).

Built with Electron, React and TypeScript.

![Snapmark 0.1.1: a captured region marked up with a box, ellipse, arrow, line, pen stroke, highlighter and text](docs/images/0.1.1/editor.png)

**[Download Snapmark 0.1.1 for Windows](https://github.com/TeddyBegen/Snapmark/releases/latest)** (`Snapmark.Setup.0.1.1.exe`)

- **One shortcut to capture.** Press **Ctrl+Shift+X** anywhere. The screen freezes and dims, and you drag out the region you want.
- **Mark it up.** Arrows, rectangles, ellipses, lines, free-hand pen, highlighter and text, in eight colours (plus a custom one) and four thicknesses.
- **Every mark stays editable.** Select, move, recolour or delete any mark until you copy, with full undo and redo.
- **Copy and paste.** **Ctrl+C** puts the flattened image on the clipboard, ready to paste into chat, email or a document. **Ctrl+S** saves a PNG.
- **Out of the way.** Snapmark lives in the system tray. The installer needs no admin rights.

## What's new in 0.1.1

0.1.1 is a visual overhaul; capturing, marking up and copying work as in 0.1.0.

- **New "Dusk" theme.** Night-blue surfaces with one periwinkle accent. The tool rail, colour bar and labels float as frosted glass panels.
- **The top bar is the title bar.** The native window frame is gone, and the window buttons sit at the right end of the toolbar.
- **Brighter mark colours.** The palette uses vivid system colours that read well on both light and dark screenshots.
- **Matching selection line.** Selected marks in the editor and the capture selection both use the same cyan line, with a dark edge so it shows on any background.
- **Gliding highlights.** The highlight on the active tool, colour or thickness slides to the new choice instead of jumping.
- **Friendlier empty state** with a capture glyph and a starry backdrop, and notices that fade out instead of vanishing.
- **For developers:** a build run from source shows up as "Snapmark Dev" and runs beside the installed app instead of handing off to it.

## Screenshots

**1. Capture.** Press Ctrl+Shift+X and drag over the frozen screen. The size of the selection is shown as you drag. Click once to take the whole screen instead.

![The capture overlay: the screen is dimmed except for the region being selected, with a cyan selection line and a 1000 × 560 size label](docs/images/0.1.1/overlay.png)

**2. Mark it up.** The region opens in the editor. Pick a tool from the left, and a colour and thickness from the top bar.

![The editor with one of every mark drawn on the captured region](docs/images/0.1.1/editor.png)

**3. Copy.** Ctrl+C copies the result, flattened, at the capture's full resolution:

![The flattened image that lands on the clipboard](docs/images/0.1.1/annotated.png)

With nothing open, the editor offers to capture, paste or open an image:

![The empty editor with the capture glyph and Capture region, Paste image and Open file buttons](docs/images/0.1.1/empty.png)

<details>
<summary>How 0.1.0 looked</summary>

![The 0.1.0 editor in its original grey theme with the same marks drawn](docs/images/0.1.0/editor.png)

![The 0.1.0 empty editor](docs/images/0.1.0/empty.png)

![The 0.1.0 capture overlay with a blue selection line](docs/images/0.1.0/overlay.png)

</details>

## Use

```sh
npm install
npm start          # build and run
npm run dev        # run with hot reload for the editor UI
npm run dist       # build the Windows installer: release/Snapmark-Setup-<version>.exe
```

Or download the installer from [Releases](https://github.com/TeddyBegen/Snapmark/releases). Run it once. It installs Snapmark for your user (no admin needed) and adds Start menu and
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

`npm run dist` empties `release/` first, so it only ever holds the current build. The folder is not
committed: every published installer lives on the Releases page.

### Releasing

1. `npm version patch` (or `minor` / `major`): bumps `package.json`, commits, and tags `vX.Y.Z`.
2. `git push --follow-tags`.
3. The **Release** workflow checks the tag matches `package.json`, runs the type check and tests, builds
   the installer on GitHub, and opens a **draft** release with generated notes and the installer's SHA-256.
4. Edit the notes on GitHub and press **Publish**.

The **CI** workflow runs the same checks and build on every push to `main` and every pull request, and keeps
the installer as a downloadable artifact for 14 days.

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

## License

[MIT](LICENSE). Snapmark is provided as is, without warranty.
