# Glyphdrift

Turn any image into interactive ASCII art that you can use as a live Windows wallpaper.

[GlpyhDrift](https://lmilazzo.github.io/GlyphDrift/)

Every character is its own particle. Move your cursor through the picture and the characters flow aside, pile up around the hole, then drift home and rebuild it.

![A cloaked knight holding a sword upright in a dark field. The cursor draws winding trails through the clouds and cloak, which close up behind it.](docs/demo-knight.webp)

![A sword in front of a moon, drawn in text characters. A cursor sweeps through it, the characters scatter, and the picture rebuilds.](docs/demo.gif)

![A winged creature in silhouette against a pale sky of characters. The cursor cuts trails through the sky that fill back in.](docs/demo-dragon.webp)

- **Nothing to install.** Glyphdrift is a web page with no dependencies and no build step.
- **Private.** Your images are processed in your browser and never uploaded.
- **One-file export.** Each artwork becomes a single HTML file that works offline.

## Contents

- [Quick start](#quick-start)
- [Use it as a wallpaper](#use-it-as-a-wallpaper)
- [Get a good result](#get-a-good-result)
- [Controls](#controls)
- [Troubleshooting](#troubleshooting)
- [How it works](#how-it-works)
- [Development](#development)
- [Licence](#licence)

## Quick start

1. On this page, choose **Code → Download ZIP**, then unzip it.
2. Double-click `index.html` to open Glyphdrift in your browser.
3. Choose **Open image**, or drop or paste an image anywhere on the page.
4. Adjust the controls, and move your cursor through the picture to try it.
5. Choose **Export web page** to save your artwork as an HTML file.

The exported file contains a copy of your image, so only share it if you're happy to share the image too.

Glyphdrift works best in a current version of Chrome or Edge. Other browsers need WebGL 2 support.

Settings are not saved when you close the page, so export before you leave.

## Use it as a wallpaper

Windows can't show a web page as wallpaper by itself, so you need a wallpaper app. **Run only one at a time.** Two wallpaper apps running together can cover your desktop icons.

Use the HTML file you exported, not `index.html`, which is the editor. Keep the exported file somewhere permanent.

### Wallpaper Engine (recommended)

Glyphdrift works well in [Wallpaper Engine](https://www.wallpaperengine.io), a paid app on Steam.

1. Right-click the Wallpaper Engine icon near the clock and choose **Create Wallpaper**.
2. In the editor, choose **Create Wallpaper** and select your exported file.
3. Save it, then pick it from your library.

### Lively Wallpaper (free)

[Lively Wallpaper](https://github.com/rocksdanister/lively) is a free, open source alternative.

1. Install Lively and open it.
2. Drag your exported file into the Lively window.
3. If it only appears in the library, click it to set it as your wallpaper.

### Tips

- Just move the cursor. You don't need to click, and dragging on the desktop also draws the Windows selection box.
- Use **Across** and **Down** to keep the artwork clear of your icons.
- The character grid is built to fit the screen when the wallpaper loads, so one export works at different resolutions.
- To change a wallpaper, adjust it in Glyphdrift, export it again and add the new file.

## Get a good result

Images with one clear subject, strong light and shadow, and a plain background work best. Statues, portraits, animals and objects on black are good places to start.

| If the picture | Try |
|---|---|
| Looks muddy or flat | Raise **Contrast** and **Detail** |
| Is hard to recognise | Lower **Character size** |
| Has a filled-in background | Raise **Clear background** |
| Has lost part of the subject | Lower **Clear background** |
| Looks like a photo negative | Toggle **Swap light and dark** |
| Has the wrong parts in colour | Change **Accent from**, or lower **Accent reach** |

## Controls

Press `H` to hide or show the panel.

### Picture

| Control | What it does |
|---|---|
| Fit | Shows the whole image, or fills the screen and crops the rest |
| Size | Scales the picture |
| Across, Down | Moves the picture |
| Contrast, Brightness | Adjusts light and dark before characters are chosen |
| Detail | Sharpens small features |
| Clear background | Removes the area around the edge that shares the background colour. 0 turns it off |
| Swap light and dark | Inverts the picture |

### Characters

| Control | What it does |
|---|---|
| Style | Classic ASCII, Letters, Code, Binary, Dots, Pixels, or your own characters |
| Character size | Smaller characters show more detail |
| Grain | Mixes neighbouring characters to smooth the shading |
| Draw outlines with strokes | Uses `-` `\` `\|` `/` along strong edges. No effect on Dots and Pixels |

With **Your own**, type the characters in any order. Glyphdrift measures how much ink each one uses and sorts them from light to dark.

### Colour

| Control | What it does |
|---|---|
| Theme | Charcoal, Black, Blue or Paper |
| Accent from | Which of the image's colours stands out. Everything else uses the theme colour |
| Accent colour | The colour used for those parts |
| Accent reach | How close a colour must be to count |

**Strongest colour** picks the accent for you. It skips any colour that covers a large part of the picture.

### Motion

| Control | What it does |
|---|---|
| Brush size | Size of the hole around the cursor |
| Push | How strongly characters are pushed and dragged |
| Rebuild speed | How quickly the picture comes back |
| Glow | Strength of the outline glow, passing glint and star twinkle |
| Stars | Number of stars in empty areas |

Moving the cursor opens a hole that closes when the cursor stops. Holding the mouse button keeps it open.

## Troubleshooting

**My desktop icons disappeared.**
Close your wallpaper app and check whether a second one is running. If the icons don't return, press `Ctrl + Shift + Esc`, right-click **Windows Explorer** and choose **Restart**. Then use only one wallpaper app.

**The wallpaper doesn't react to the cursor.**
Check that your wallpaper app passes mouse input to wallpapers. In Lively, look under **Settings → Wallpaper → Interaction → Wallpaper Input**.

**The glow and stars don't move.**
Glyphdrift follows the Windows reduced motion setting. Check that **Settings → Accessibility → Visual effects → Animation effects** is on. The cursor effect works either way.

**It says WebGL 2 is not supported.**
Update your browser and graphics driver, and check that hardware acceleration is on in your browser settings.

**My image won't open.**
Convert it to PNG, JPEG or WebP. Many browsers can't open HEIC photos.

**It uses too much power.**
Raise **Character size**, set **Glow** to 0, and set your wallpaper app to pause when other windows cover the desktop.

## How it works

1. **Measure the characters.** Each character is drawn once, and its ink is counted to rank it from light to dark.
2. **Read the image.** The image is sampled once per grid cell. Glyphdrift clears the background, stretches the tones and finds the accent colour.
3. **Choose characters.** Each cell gets the character closest to its tone. Rounding errors are passed to neighbouring cells, and strong edges can become strokes.
4. **Animate.** The graphics card simulates every character using WebGL 2 transform feedback. A damped spring pulls each one to its cell. The cursor pushes characters away and briefly weakens their springs, which creates the trailing hole and gradual rebuild.
5. **Rest.** When everything has settled, the simulation stops and drawing drops to about 30 frames per second. With **Glow** at 0, drawing stops too.

## Development

There is nothing to compile. Edit a file and reload `index.html`.

| File | Purpose |
|---|---|
| `index.html` | Editor page and controls |
| `src/runtime.js` | Image conversion, simulation and drawing |
| `src/app.js` | Editor behaviour and export |
| `src/sample.js` | Holds the starting picture |
| `src/style.css` | Editor styles |

`src/runtime.js` is one self-contained function because the exporter copies its source into every exported page. Keep everything it needs inside that function.

Default settings, themes and character sets are at the top of `src/runtime.js`. A new theme or character set also needs an option in `index.html`.

Bug reports and pull requests are welcome. For a problem with an artwork, include your browser, your settings and, if you can share it, the image.

## Licence

The code is available under the [MIT License](LICENSE).
