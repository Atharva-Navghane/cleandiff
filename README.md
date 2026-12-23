# CleanDiff

A minimal, browser-only diff tool for text, JSON, and `.env` files. Everything runs locally in your browser — nothing is uploaded, logged, or sent to a server.

*Couldn't find a diff tool that wasn't covered in ads, paywalls, or "please upload your prod config" vibes, so I built one myself.*

**[Open CleanDiff Live](https://atharva-navghane.github.io/cleandiff/)**

![CleanDiff side-by-side diff showing formatted JSON, redacted API key, and inline word highlights](./docs/screenshot.png)

## Features

- **Side-by-side & Unified views** with synced horizontal scrolling across both panes
- **Word & Character inline diff** — smoothly highlights exact changed tokens by default, or toggle **Char diff** to catch single-letter typos
- **Format JSON & Sort keys** — pretty-prints messy JSON and sorts object keys alphabetically (array order preserved)
- **Redact secrets** — masks API keys, `.env` values, `Bearer` tokens, common key prefixes, JWTs, and emails before sharing
- **Comparison toggles** — ignore whitespace, ignore case, collapse unchanged lines (keeping 2 lines of context), and character-level diff
- **Open file / Drag & drop** — load local text, JSON, `.env`, or code files directly into either pane
- **Copy diff / Export `.diff`** — copy a clean unified text diff (`Ctrl/Cmd + Shift + C`) or download `cleandiff.diff`
- **Serverless share link** — compresses both panes into the URL `#d=` fragment (no backend required)
- **Light & dark themes** with a built-in **Guide** dialog (press `?` anytime outside text boxes)

## Architecture

CleanDiff uses plain HTML, CSS, and JavaScript with zero build step and zero runtime dependencies. See [ARCHITECTURE.md](./ARCHITECTURE.md) for the data flow diagram.

| File | Responsibility |
| --- | --- |
| `index.html` | Page layout, toolbar, input panes, diff area, SEO metadata, and Guide dialog |
| `style.css` | Light/dark design tokens, hairline borders, diff colors, and responsive grid |
| `diff.js` | Pure diffing, inline word/char highlighting, JSON formatting, and secret redaction |
| `app.js` | DOM wiring, synced scrolling, file loading, URL-fragment sharing, and safe `textContent` rendering |
| `diff.test.js` | Unit tests for `diff.js` using Node's built-in test runner |

## Usage

Open `index.html` directly in any modern browser, or use the [live GitHub Pages site](https://atharva-navghane.github.io/cleandiff/).

## Running Tests

Requires Node.js 18+:

```bash
node --test
```

Tests also run automatically on every push and pull request via GitHub Actions (`.github/workflows/test.yml`).

## Privacy Notes

- All comparison, formatting, and redaction happen inside your browser tab.
- **Share link** stores the content inside the URL `#` fragment (not sent to a server when hosted on static pages), but anyone holding the link can read it — run **Redact secrets** first if the content is sensitive.
- User input is always rendered with `textContent` (never `innerHTML`), so pasted HTML or scripts cannot execute.

## License

[MIT](./LICENSE) — Copyright (c) 2026 Atharva Navghane
