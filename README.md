<p align="center">
  <img src="brand/logo/kiwi-logo-horizontal.png" alt="KIWI PDF Reader" width="420">
</p>

<p align="center">
  A simple, lightweight, open-source PDF reader for Windows, in Arabic and English.<br>
  <a href="https://mohamedalfarrag.github.io/kiwi-pdf-reader/"><b>Website</b></a> · <a href="README.ar.md">اقرأ بالعربية</a>
</p>

---

![KIWI reading a PDF](docs/screenshots/reading-en.png)

## Features (KIWI Study 1.0)

- Open and read PDF files, including Arabic documents (powered by Mozilla's PDF.js).
- Zoom in and out, fit to width, fit to page, or pick a zoom level.
- Previous / next buttons and a page number field, with the current page and the total page count.
- Smooth mouse-wheel scrolling through all pages; Ctrl + wheel to zoom.
- Select and copy text (mouse, `Ctrl+C`, `Ctrl+A`, or right-click > Copy), including Arabic.
- Clickable links: links inside the document jump to their page; web links open in your browser after you confirm.
- Tabs: each file you open appears in its own tab next to the others. When you close the window with several tabs open, KIWI asks before closing them all.
- Reopens every file at the page where you stopped, with its zoom and view. Recent files are listed on the start screen.
- Themes: Kiwi light, Kiwi dark (cream and green), classic dark (black and white), or follow Windows. Page colour: normal, warm cream, or night.
- Book reading: two pages side by side like a printed book (with a right-to-left option for Arabic books), one page at a time, and a full-screen reading mode without the toolbar.
- Sidebar with the table of contents, page thumbnails, your bookmarks and your notes.
- **Study tools:** highlight text in yellow, green, pink or blue; add a note to a highlight or a sticky note anywhere on the page. Press `Ctrl+S` to save them inside the PDF itself as standard PDF annotations, so other PDF readers (Adobe Acrobat, Edge, Chrome…) show them too. KIWI asks before closing a file with unsaved changes.
- Keyboard shortcuts for common actions (press **F1** in the app to see them all).
- Interface in **English** and **Arabic**, with a proper left-to-right and right-to-left layout.
- Open files from the Open button, by drag and drop, from Explorer's "Open with", or by double-click once KIWI is your default PDF app.
- On first launch, KIWI politely offers to become your default PDF app. It never changes the default without your consent (see [Default PDF app](#default-pdf-app)).

| English | العربية |
| --- | --- |
| ![Welcome screen in English](docs/screenshots/welcome-en.png) | ![Welcome screen in Arabic](docs/screenshots/welcome-ar.png) |

### Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Open a file | `Ctrl+O` |
| Close the current tab | `Ctrl+W` |
| Next / previous tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Next / previous page | `PageDown` / `PageUp`, `→` / `←` (mirrored in Arabic) |
| First / last page | `Home` / `End` |
| Go to page number | `Ctrl+G` |
| Bookmark the current page | `Ctrl+D` |
| Highlight the selected text | `H` |
| Add a note (then click on the page) | `N` |
| Save highlights and notes into the file / save as | `Ctrl+S` / `Ctrl+Shift+S` |
| Copy selected text | `Ctrl+C` |
| Select all text on the shown pages | `Ctrl+A` |
| Zoom in / out | `Ctrl++` / `Ctrl+-`, or `Ctrl` + mouse wheel |
| Actual size (100%) | `Ctrl+0` |
| Fit width / fit page | `Ctrl+1` / `Ctrl+2` |
| Two pages / continuous | `Ctrl+3` |
| Show or hide the sidebar | `F4` |
| Reading mode (Esc to leave) | `F5` |
| Full screen | `F11` |
| Switch language | `Ctrl+Shift+L` |
| Show shortcuts | `F1` |

## Editions: choose the one that suits you

KIWI comes in three named editions, each complete and standalone, with its own version line. Every one stays available on the [Releases](../../releases) page. Pick the one that fits you; **Study** is the main edition.

| Edition | Best for | Highlights |
| --- | --- | --- |
| **KIWI Lite 1.0** | Opening and viewing PDFs as simply as possible | Viewing, zoom, page navigation, shortcuts, Arabic and English |
| **KIWI Reader 1.0** | Reading books and long documents every day | Everything in Lite, plus tabs, copy text, clickable links, reopen at the last page, themes, two-page book view, reading mode, contents, thumbnails and bookmarks |
| **KIWI Study 1.0** (main) | Studying and reviewing | Everything in Reader, plus highlights and notes saved inside the PDF |

Full comparison: **[docs/VERSIONS.md](docs/VERSIONS.md)**.

## Install (users)

1. Go to the [Releases](../../releases) page.
2. Download `KIWI-<Edition>-Setup-<version>.exe` (for example `KIWI-Study-Setup-1.0.0.exe`).
3. Run it and follow the steps. No administrator rights are needed for a per-user install.

> The installer is not code-signed yet, so Windows SmartScreen may show "Windows protected your PC". Click **More info**, then **Run anyway**. See [Code signing](docs/RELEASING.md#code-signing) for how to sign it.

## Technology choices

| Need | Choice | Why |
| --- | --- | --- |
| Desktop app on Windows | [Electron](https://www.electronjs.org/) | Mature, well documented, and builds reliably on Windows and in GitHub Actions. Its Chromium engine handles Arabic shaping, bidirectional text and RTL layout out of the box. |
| PDF rendering | [PDF.js](https://mozilla.github.io/pdf.js/) (`pdfjs-dist`) | Mozilla's open-source engine used by Firefox. Renders embedded Arabic fonts correctly and ships the CMaps and standard fonts needed for older PDFs. |
| Installer | [electron-builder](https://www.electron.build/) (NSIS) | Produces a standard Windows `.exe` installer with Start-menu and desktop shortcuts and an uninstaller, and lets us register KIWI as a PDF app with a small custom script. |
| Interface fonts | Poppins (Latin) and Tajawal (Arabic) | Both under the SIL Open Font License, so they can be bundled. Poppins is the brand's secondary font; Tajawal pairs well with it for Arabic. |

**Trade-off:** Electron bundles a browser engine, so the installer is about 110 MB. A lighter option such as Tauri needs a Rust toolchain and Visual Studio build tools; Electron was chosen so that anyone with Node.js can build the project.

## Develop

### Requirements

- Windows 10 or 11
- [Node.js](https://nodejs.org/) 24 LTS (see `.nvmrc`) with npm
- Git

### Get started

```powershell
git clone https://github.com/mohamedalfarrag/kiwi-pdf-reader.git
cd kiwi-pdf-reader
npm ci
npm start
```

`npm start` opens KIWI in development mode. To open a file directly: `npm start -- "C:\path\to\file.pdf"`.

### Build the installer

```powershell
npm run dist
```

The installer is written to `dist\KIWI-Study-Setup-<version>.exe`. `npm run pack` builds an unpacked app in `dist\win-unpacked\` without an installer, which is faster for testing.

### Troubleshooting

- **Electron download:** newer npm versions can skip package install scripts, so `npm start` downloads the Electron runtime itself the first time it runs (once, about 100 MB).
- **The build fails with a code-signing error:** set `CSC_IDENTITY_AUTO_DISCOVERY=false` (PowerShell: `$env:CSC_IDENTITY_AUTO_DISCOVERY="false"`) before `npm run dist`.

### Other scripts

| Command | What it does |
| --- | --- |
| `npm run icons` | Regenerates `build/icon.ico`, `build/file-pdf.ico` and the in-app logo from `brand/logo/kiwi-logo-horizontal.svg`. |
| `npm run fonts` | Copies the Poppins and Tajawal font files from `node_modules` into `src/renderer/assets/fonts`. |
| `npx electron scripts/screenshot.js [file.pdf]` | Launches KIWI, runs scripted UI steps and saves screenshots (handy for checking RTL layouts). |

## Project structure

```
.
├── .github/workflows/   # CI: build on every push, release on version tags
├── brand/               # Final logo files, colours and fonts
├── build/               # Installer resources: icons and installer.nsh
├── docs/                # Release guide, editions, handover notes (HANDOVER.md), screenshots
├── scripts/             # Icon, font and screenshot helper scripts
├── src/
│   ├── main/            # Electron main process
│   │   ├── main.js          # Window, file opening, IPC, single instance
│   │   ├── preload.js       # Safe bridge between the UI and the main process
│   │   ├── annotations.js   # Writes highlights and notes into the PDF (pdf-lib)
│   │   ├── default-app.js   # Opens Windows "Default apps" settings (never changes them)
│   │   └── settings.js      # Small JSON settings file in %APPDATA%
│   └── renderer/        # The interface (HTML, CSS, JS)
│       ├── app.js           # Viewer: rendering, zoom, navigation, shortcuts
│       ├── study.js         # Highlights, notes and the notes list (Study edition)
│       ├── i18n.js          # English and Arabic text
│       ├── index.html
│       ├── styles.css       # Kiwi colours, RTL/LTR layout
│       └── assets/          # Logo and fonts
├── LICENSE
└── package.json         # Scripts, dependencies and electron-builder settings
```

## Default PDF app

Since Windows 10, an app cannot make itself the default for a file type: the person has to choose it in **Settings > Apps > Default apps**. KIWI follows that rule:

- The installer only registers KIWI as an app that *can* open PDFs, so it appears in **Open with** and in **Default apps**. It does not change the current default (see `build/installer.nsh`).
- On first launch KIWI asks whether you would like to make it the default. If you say yes, it opens the Default apps page in Windows Settings, where you confirm the choice yourself. "Ask me later" asks again next time; "No, thanks" never asks again.
- You can do this any time from the **⋮** menu: *Make KIWI the default PDF app…*

## Brand

Colours and fonts from the KIWI brand guide. See [brand/README.md](brand/README.md).

| Colour | Hex |
| --- | --- |
| Kiwi brown | `#85603C` |
| Kiwi green | `#9FC651` |
| Light green | `#BCD471` |
| Dark green | `#82A440` |
| Cream | `#F7EFC8` |
| Ink | `#1C1C1C` |

## Releasing

See [docs/RELEASING.md](docs/RELEASING.md). In short: bump the version in `package.json`, commit, then push a tag such as `v1.0.1`. GitHub Actions builds the installer and publishes a release with it attached.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md).

## Author

KIWI PDF Reader is created and maintained by **Mohamed Farrag** ([@mohamedalfarrag](https://github.com/mohamedalfarrag)), lead developer.

## License

KIWI PDF Reader is released under the [MIT License](LICENSE).

The MIT License was chosen because it is short, widely understood and permissive: anyone may use, modify and redistribute KIWI, including in other projects, as long as the copyright notice is kept. It is compatible with the licenses of everything KIWI bundles: Electron (MIT), PDF.js (Apache-2.0), pdf-lib (MIT) and the Poppins and Tajawal fonts (SIL Open Font License 1.1, see `src/renderer/assets/fonts`).

The KIWI name and logo are the project's brand assets; please don't use them to promote a different product.
