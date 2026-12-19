# chunk-bench

A zero-build, browser-based workbench for inspecting and comparing document chunking strategies for Retrieval-Augmented Generation (RAG).

Live app: https://chunk-bench.pages.dev

## What Is RAG Chunking?

When an AI application searches your documents (a pattern called RAG), it cannot feed an entire book or PDF into a prompt at once. Instead, it splits each document into smaller pieces called **chunks**, embeds them into a vector database, and retrieves only the most relevant pieces at query time.

## Why Boundaries and Overlap Matter

- **Chunk Boundaries**: Cutting text blindly mid-sentence or mid-heading breaks context. Good boundaries keep related sentences, paragraphs, or Markdown sections together so search results stay coherent.
- **Chunk Overlap**: Repeating a small window of text from the end of one chunk at the start of the next prevents important ideas or clauses from getting lost when they straddle a split point.

## The 4 Splitting Engines

1. **Fixed-Size**: Slices text into uniform windows with a sliding overlap. Simple and predictable, though it can split mid-word or mid-sentence.
2. **Recursive**: Tries splitting on natural separators in priority order (`\n\n`, `\n`, `. `, ` `) before falling back to character boundaries.
3. **Sentence**: Segments text at sentence endings (`.`, `!`, `?`, newlines) and packs complete sentences up to your target size budget.
4. **Heading-Aware**: Tracks Markdown `#`, `##`, and `###` headings and prepends active section breadcrumbs to child chunks so every chunk keeps its document context.

## Single vs. Independent Compare Mode

- **Single Mode**: Tune one splitting engine, switch between `Tokens` (estimated at ~4 chars/token) and `Chars`, and inspect every chunk's exact character offsets, overlap prefix, and 4-metric telemetry strip.
- **Compare Mode**: Run **Strategy A** and **Strategy B** side by side on the same document with independent engines, chunk sizes, and overlap sliders (for example, `Recursive (256 / 32)` vs. `Fixed-Size (512 / 64)`).

## 100% Client-Side Privacy

All text splitting, telemetry calculation, and file parsing run locally in your browser. Your documents are never uploaded to a server. If you open a `.pdf` file, `pdfjs-dist` (`4.10.38`) is loaded on demand from jsDelivr CDN and executed locally in the browser.

## Run Locally

Serve the repository root over HTTP (required for ES modules):

```bash
npx serve .
```
Built by [Amogh Bhise](https://amoghbhise.is-a.dev) (Thunderbird).

## License

MIT
