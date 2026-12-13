# Chunk-Bench Workbench — Design System & Implementation Spec

> **Design Philosophy:** Swiss-inspired, strictly monochrome, precision engineering workbench. Zero colored accents—visual hierarchy is achieved exclusively through surface elevation, hairline borders, typographic weight, and `tabular-nums` alignment.

---

## 1. Color Tokens (Strictly Monochrome)

### Dark Mode (`html.dark`)
| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#050507` | Root viewport background, deepest layer |
| `--bg-rail` | `#07070A` | Left Control Rail, Top Bar background |
| `--bg-surface` | `#0B0B0F` | Primary cards, Chunk Canvas, Export Modal |
| `--bg-elevated` | `#14141A` | Active tabs, hover states, slider tracks, badges |
| `--text-primary` | `#E8E8EC` | Headings, primary copy, active values |
| `--text-secondary` | `#9A9AA6` | Labels, metadata, inactive tabs, gutter numbers |
| `--border-hairline` | `rgba(255, 255, 255, 0.08)` | Primary structural dividers (1px) |
| `--border-subtle` | `rgba(255, 255, 255, 0.04)` | Inner row dividers, subtle card outlines |
| `--border-focus` | `rgba(255, 255, 255, 0.24)` | Active input/button focus rings |
| `--band-even` | `rgba(255, 255, 255, 0.02)` | Alternating chunk band (even) |
| `--band-odd` | `transparent` | Alternating chunk band (odd) |

### Light Mode (`:root` / default)
| Token | Hex / Value | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F5F5F7` | Root viewport background, deepest layer |
| `--bg-rail` | `#EBEBF0` | Left Control Rail, Top Bar background |
| `--bg-surface` | `#FFFFFF` | Primary cards, Chunk Canvas, Export Modal |
| `--bg-elevated` | `#E4E4EA` | Active tabs, hover states, slider tracks, badges |
| `--text-primary` | `#0B0B0F` | Headings, primary copy, active values |
| `--text-secondary` | `#52525E` | Labels, metadata, inactive tabs, gutter numbers |
| `--border-hairline` | `rgba(11, 11, 15, 0.10)` | Primary structural dividers (1px) |
| `--border-subtle` | `rgba(11, 11, 15, 0.05)` | Inner row dividers, subtle card outlines |
| `--border-focus` | `rgba(11, 11, 15, 0.28)` | Active input/button focus rings |
| `--band-even` | `rgba(11, 11, 15, 0.025)` | Alternating chunk band (even) |
| `--band-odd` | `transparent` | Alternating chunk band (odd) |

---

## 2. Spacing, Radius, Transitions & Typography

### 8pt Spacing Scale
- `--space-1`: `4px` (0.25rem) — tight inline gaps, badge padding
- `--space-2`: `8px` (0.5rem) — icon-to-label, compact control gaps
- `--space-3`: `12px` (0.75rem) — input padding, card internal gaps
- `--space-4`: `16px` (1rem) — standard section padding, rail padding
- `--space-6`: `24px` (1.5rem) — canvas padding, modal padding
- `--space-8`: `32px` (2rem) — major layout section separation

### Border Radius
- `--radius-sm`: `4px` — badges, kbd tags, slider thumbs, small buttons
- `--radius-md`: `6px` — inputs, segmented controls, chunk cards
- `--radius-lg`: `8px` — Export Modal, main containers

### Transitions
- `--transition-fast`: `120ms cubic-bezier(0.2, 0, 0, 1)` — hover, active, toggle states
- `--transition-base`: `180ms cubic-bezier(0.2, 0, 0, 1)` — modal/drawer mount, tab switch

### Typography (`Inter` + `JetBrains Mono`)
- **UI Sans (`Inter`)**:
  - `14px / 20px`, `font-weight: 600`, `tracking: -0.01em` — Top Bar title, Modal header
  - `13px / 18px`, `font-weight: 500` — Primary UI labels, buttons, engine names
  - `12px / 16px`, `font-weight: 500`, `uppercase`, `tracking: 0.06em` — Section headers (`INPUT`, `SPLITTING ENGINE`, `PARAMETERS`)
  - `11px / 16px`, `font-weight: 400` — Helper text, secondary descriptions
- **Monospace (`JetBrains Mono`)** — Always apply `font-variant-numeric: tabular-nums`:
  - `20px / 24px`, `font-weight: 600` — Telemetry Strip metric values
  - `13px / 22px`, `font-weight: 400` — Chunk Canvas body text
  - `11px / 16px`, `font-weight: 500` — Gutter indices (`#01`), token counts, `[start..end]` offsets, slider readouts

---

## 3. Component Specifications

### A. Top Bar (`height: 48px`)
- **Layout**: Full-width, `border-bottom: 1px solid var(--border-hairline)`, `background: var(--bg-rail)`, `padding: 0 16px`, `display: flex; align-items: center; justify-content: space-between`.
- **Left**: Brand mark + `chunk-bench` title (`14px` semibold).
- **Center**: Segmented mode toggle: `Single` | `Compare` (`height: 28px`, `padding: 2px`, `border-radius: 6px`, `border: 1px solid var(--border-hairline)`).
- **Right**: Utility actions (`gap: 8px`):
  - `Theme` toggle (Sun/Moon icon button)
  - `GitHub` link (external icon button)
  - `Reset` button (ghost button, resets parameters & sample)
  - `Export` button (primary monochrome button: `bg: var(--text-primary)`, `color: var(--bg-surface)`)

### B. Left Control Rail (`width: 296px`, fixed)
- **Layout**: `border-right: 1px solid var(--border-hairline)`, `background: var(--bg-rail)`, `overflow-y: auto`, `padding: 16px`, `gap: 24px`.
- **1. Input Source**:
  - 3-tab switcher: `Samples` | `Paste` | `Upload`
  - `Samples`: Preset selector list/dropdown (e.g., Technical Docs, Legal Contract, JSON Payload, Markdown).
  - `Paste`: Monospace `<textarea>` with character/token live count.
  - `Upload`: Dashed hairline dropzone (`1px dashed var(--border-focus)`) accepting `.txt`, `.md`, `.json`.
- **2. Splitting Engines (4 options)**:
  - Radio-card list (`gap: 6px`):
    1. `Recursive Character`
    2. `Fixed-Size Token`
    3. `Markdown Header`
    4. `Semantic Sentence`
  - Active card: `background: var(--bg-elevated)`, `border: 1px solid var(--border-focus)`.
- **3. Unit Toggle & Parameters**:
  - Segmented unit toggle: `Tokens` | `Chars`
  - **2 Sliders** (each with label + `tabular-nums` live value readout):
    - `Chunk Size` (e.g., `64`–`2048`)
    - `Chunk Overlap` (e.g., `0`–`512`)

### C. Main Workspace (Right Column, `flex: 1`, `min-width: 0`)
- **1. 4-Metric Telemetry Strip** (`height: 64px`, `border-bottom: 1px solid var(--border-hairline)`, `grid-template-columns: repeat(4, 1fr)`):
  - `TOTAL CHUNKS` (count)
  - `AVG TOKENS / CHUNK` (or Chars)
  - `OVERLAP RATIO` (`%`)
  - `PROCESS TIME` (`ms`)
  - Each cell separated by `1px solid var(--border-hairline)` right border; label `11px` uppercase `--text-secondary`, value `20px` `JetBrains Mono` `tabular-nums`.
- **2. Chunk Canvas** (`flex: 1`, `overflow-y: auto`, `padding: 24px`, `background: var(--bg-canvas)`):
  - **Toolbar**: Chunk count summary + `Copy JSON` button (`height: 28px`, ghost/outline).
  - **Chunk Row / Card**:
    - Alternating background: `--band-even` / `--band-odd`, `border: 1px solid var(--border-subtle)`, `border-radius: 6px`.
    - **Header / Metadata Bar**:
      - Left: `#01` gutter index (`JetBrains Mono`, `--text-secondary`).
      - Right: Token count badge (e.g., `128 tok`) + `[start..end]` character offset (`[0..512]`, `JetBrains Mono`, `tabular-nums`).
    - **Body**: `13px / 22px` `JetBrains Mono` text content.
    - **Overlap Strip**: When overlap > 0, render a dedicated `OVERLAP` strip at the boundary using a subtle 45-degree diagonal hatch pattern (`repeating-linear-gradient(-45deg, transparent, transparent 4px, var(--border-hairline) 4px, var(--border-hairline) 5px)`) with a `10px` uppercase `OVERLAP` label.

### D. 2-Column Compare Mode
- Activated via Top Bar `Compare` toggle.
- Main Workspace splits into 2 equal columns (`grid-template-columns: 1fr 1fr`, `gap: 1px`, `background: var(--border-hairline)`).
- Each column has its own independent Engine selector header, 4-metric Telemetry Strip (compact), and synchronized/scrollable Chunk Canvas for side-by-side diffing.

### E. Export Modal (`width: 640px`, centered)
- **Backdrop**: `rgba(0, 0, 0, 0.6)` (Dark) / `rgba(11, 11, 15, 0.25)` (Light), `backdrop-filter: blur(4px)`.
- **Container**: `max-width: 640px; width: 100%`, `background: var(--bg-surface)`, `border: 1px solid var(--border-hairline)`, `border-radius: 8px`.
- **3-Tab Header**: `JSON` | `LangChain` | `LlamaIndex`
- **Body**: Read-only `JetBrains Mono` (`12px`) code preview block (`background: var(--bg-canvas)`, `border: 1px solid var(--border-subtle)`, `max-height: 360px`, `overflow: auto`).
- **Footer**: `Copy Code` + `Download .json` / `.py` actions.
