# Wplace Helper (checkerboard + template)

A browser extension and userscript for [wplace.live](https://wplace.live) that places **pending** pixels:

- **Template**: load an image (and set its top-left point) or a `.wplace` file, which also keeps the position and is read the way wplace.live reads it (same scaling, same color matching). Only missing or wrong pixels are placed.
- **Checkerboard**: fills an area (points A–B) with a checkerboard in a color of your choice, picking the parity automatically.

You press **Paint** yourself to submit them.

## Install

### As a browser extension (no Tampermonkey needed)

For Chrome, Edge, Brave and other Chromium browsers (version 111 or newer):

1. Download `wplace-helper-extension-<version>.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the unzipped `wplace-helper-extension` folder. Keep the folder: the browser loads the extension from it.
4. Reload wplace.live.

### As a userscript

1. Install [Tampermonkey](https://www.tampermonkey.net/) or Violentmonkey.
2. Open [`wplace-helper.user.js`](wplace-helper.user.js) as raw and press Install.

Use one or the other, not both.

## Usage

1. Zoom in to the area and open Paint.
2. In the "🎨 Wplace Helper" panel choose Checkerboard or Template, and set the points with the crosshair in the center (⊕).
3. 🔍 shows how many pixels remain, ▶ places them as pending, ■ stops.
4. Press Paint to submit.

## Build

`python3 build.py` builds the extension from `wplace-helper.user.js` into `dist/`.
