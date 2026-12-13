# chunk-bench

A zero-build, client-side document chunking workbench for RAG pipelines. Inspect chunk boundaries, overlap regions, token/character telemetry, and side-by-side splitting strategies in the browser, then export standalone JavaScript, Python, or JSON.

Live URL: https://chunk-bench.pages.dev

## Features

- **Single and Compare Modes**: Inspect a single splitting strategy or compare Strategy A vs. Strategy B side by side on the same document.
- **Flexible Document Input**: Choose from built-in technical, legal, and research samples, paste raw text, or drag-and-drop local `.txt`, `.md`, and `.pdf` files (up to 10 MB).
- **Tokens or Chars Budget**: Switch between estimated tokens (4 chars/token heuristic) and raw characters with automatic overlap clamping (`overlap < chunkSize`).
- **Overlap Visualization**: Displays exact character offsets (`start..end`) and an `OVERLAP` strip on every chunk sharing a prefix with its predecessor.
- **4-Metric Telemetry Strip**: Live readouts for total chunks, average size, min/max bounds, and overlap overhead percentage.
- **Code & Data Export**: Export zero-dependency JS/TS, Python, or `chunks.json` matching your active configuration.
- **Light and Dark Themes**: Persisted in `localStorage` with system preference detection.

## Splitting Engines

1. **Fixed-Size**: Slices text into uniform windows with sliding overlap.
2. **Recursive**: Splits along a prioritized separator hierarchy (`\n\n`, `\n`, `. `, ` `) before falling back to character boundaries.
3. **Sentence**: Segments at sentence boundaries (`.`, `!`, `?`, newlines) and packs complete sentences up to the target budget.
4. **Heading-Aware**: Tracks Markdown `#`, `##`, and `###` heading hierarchy and prepends active section breadcrumbs to child chunks.

## Client-Side Privacy

All text segmentation, telemetry computation, and file parsing run 100% locally in your browser with zero server uploads. When a `.pdf` file is opened, `pdfjs-dist` (`4.10.38`) is dynamically imported on demand from jsDelivr CDN and executed locally in the browser.

## Local Usage

Serve the repository root with any static file server (ES modules require HTTP rather than `file://`):

```bash
npx serve .
```

## License

MIT
