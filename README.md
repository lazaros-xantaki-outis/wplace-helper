# Wplace Helper (checkerboard + template)

A browser extension and userscript for [wplace.live](https://wplace.live) that places **pending** pixels:

- **Template**: load an image (and set its top-left point) or a `.wplace` file, which also keeps the position and is read the way wplace.live reads it (same scaling, same color matching). Only missing or wrong pixels are placed.
  - **Checkerboard in a template**: under *Use premium colors* choose *Checkerboard: auto parity*, *parity 0* or *parity 1* to place only every other pixel of the template (cells where x+y is even or odd). *Auto* continues the parity that already has more correct pixels. Cells to erase are always kept.
  - **Erase with Transparent**: add `"transparentRgb": [r, g, b]` to a `.wplace` file and every image pixel of exactly that color becomes a cell to erase (palette color 0, magenta in the preview). Only painted cells are erased. The color filter has *Transparent (erase)*.
- **Checkerboard**: fills an area (points A–B) with a checkerboard in a color of your choice, picking the parity automatically.

You press **Paint** yourself to submit them.

## Install

### As a browser extension (no Tampermonkey needed)

For Chrome, Edge, Brave and other Chromium browsers (version 118 or newer):

1. Download `wplace-helper-extension-<version>-unpacked.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the folder that directly contains `manifest.json`. Keep the folder: the browser loads the extension from it.
4. Reload wplace.live. Click the extension icon until its badge shows **ON**, then select **Chrome / Edge** in the helper.

### As a userscript

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [`wplace-helper.user.js`](wplace-helper.user.js) as raw and press Install.

Enable one installation at a time. The extension includes the helper.

### AutoHotkey on Windows

Run `wplace-click-bridge.ahk` with AutoHotkey v2. Select **AutoHotkey (Windows)**, click **Connect AutoHotkey**, hover over the blue **+**, then press **F8**. The status shows whether the test click reported `isTrusted=true`. Press **F9** to disconnect.

The [latest release](../../releases/latest) includes a standalone Windows test ZIP. It records `pointerdown`, `pointerup` and `click` on a local HTML page. On iOS and Android, **Manual** shows the next pixel to tap.

### Android with Firefox

Install the Wplace Phone APK and import the Android userscript from the release into Tampermonkey. Enable Wplace Phone in Android Accessibility settings. In the compact helper, select **Auto (Android)**, open the Wplace palette, and press **Place**. The service handles the touches. Select **Color** to work on one template color, and use **Settings** for the template file and batch size.

## Usage

1. Zoom in to the area and open Paint.
2. In the "🎨 Wplace Helper" panel choose Checkerboard or Template, and set the points with the crosshair in the center (⊕).
3. 🔍 shows how many pixels remain, ▶ places them as pending, ■ stops.
4. Press Paint to submit.

## Build

`python3 build.py` builds the extension from `wplace-helper.user.js` into `dist/`.
