# Contributing to KIWI PDF Reader

Thank you for helping make KIWI better. Contributions in English or Arabic are welcome.

## Before you start

- KIWI is intentionally small: it focuses on reading PDFs well. Please open an issue to discuss a new feature before writing a lot of code.
- Bug reports are very welcome. Include your Windows version, the KIWI version (⋮ menu > About KIWI) and, if possible, a PDF that shows the problem.

## Set up

```powershell
git clone https://github.com/mohamedalfarrag/kiwi-pdf-reader.git
cd kiwi-pdf-reader
npm ci
npm start
```

## Making a change

1. Create a branch from `main`, for example `fix/zoom-rounding` or `feature/thumbnails`.
2. Keep the change focused. Follow the existing style (2-space indentation, `.editorconfig`).
3. Every piece of interface text goes in `src/renderer/i18n.js`, in **both** English and Arabic.
4. Check both directions: switch the language with `Ctrl+Shift+L` and make sure the layout still looks right in Arabic (RTL). Use logical CSS properties (`margin-inline-start`, `inset-inline-end`) instead of left/right.
5. Test with a few real PDFs, including an Arabic one and a large one.
6. Run `npm run pack` (or `npm run dist`) to make sure the app still packages.
7. Open a pull request describing what changed and why, with a screenshot for visual changes.

The **Build** workflow runs on every pull request and must pass.

## Security

The interface runs with `contextIsolation`, `sandbox` and no Node.js integration. Only `src/main/preload.js` exposes a small API to the page. Please keep it that way, and validate anything that comes from the renderer in `src/main/main.js`.

If you find a security problem, please report it privately to the maintainers instead of opening a public issue.

## License

By contributing, you agree that your contributions are released under the [MIT License](LICENSE).
