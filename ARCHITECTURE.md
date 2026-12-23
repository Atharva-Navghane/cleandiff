# CleanDiff Architecture

CleanDiff is intentionally split into **4 plain files**, each with one clear job:

| File | Job |
| --- | --- |
| `index.html` | The skeleton — header, toolbar, two text boxes, and the diff area |
| `style.css` | The look & feel — neutral colors, hairline borders, dark/light theme, red/green diff lines |
| `diff.js` | The brain — pure comparison logic (no HTML access) |
| `app.js` | The glue — listens for typing/clicks, calls `diff.js`, and draws the result safely |

## How data flows

```mermaid
flowchart LR
  User["User pastes text or clicks a button"] --> HTML["index.html inputs"]
  HTML --> App["app.js (event listeners)"]
  App --> Diff["diff.js (computeDiff, toSideBySideRows, countChanges)"]
  Diff --> App
  App --> Screen["Diff table drawn with textContent"]
```

## Why this design?

1. **Zero backend:** Everything stays in your browser — nothing is ever uploaded.
2. **Safe rendering:** `app.js` uses `textContent` (never `innerHTML`), so pasted HTML or scripts can't execute.
3. **Easy to read & extend:** Next features (JSON formatting, key sorting, secret redaction) can be added cleanly as pure functions inside `diff.js`.
