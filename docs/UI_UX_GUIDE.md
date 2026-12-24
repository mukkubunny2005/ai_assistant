# UI/UX Design Guide

> **Status:** Implemented in **Phase 1 (Complete Frontend UI)** (`src/styles/theme.css`, `src/components/ui/`, `src/layouts/AppShell.tsx`, `src/pages/`).

## 1. Visual Identity & Theme Tokens

- **Aesthetic:** Futuristic Control Center — deep dark purple surfaces paired with neon violet accents, crisp borders, and restrained glow highlights.
- **Theme Support:** Full Dark Mode (primary futuristic theme) and Light Mode (clean high-contrast lavender-tinted slate surfaces), persisted in user settings once backend is connected.
- **Typography:** Clean geometric sans-serif (`Inter` / system UI stack) for interface copy and tabular numerals for metrics/latency; monospace (`JetBrains Mono` / `Cascadia Code` / `Consolas`) for code blocks, masked API key previews, and model identifiers.

### Suggested Color Palette
| Token | Dark Theme | Light Theme | Usage |
| --- | --- | --- | --- |
| `--bg-canvas` | `#090514` | `#F7F5FC` | Main app background |
| `--bg-surface` | `#120B24` | `#FFFFFF` | Cards, panels, modals |
| `--bg-elevated` | `#1B1136` | `#EFEBF9` | Hover surfaces, nested panels |
| `--accent-primary` | `#8B5CF6` | `#7C3AED` | Primary actions, active nav |
| `--accent-neon` | `#A855F7` | `#6D28D9` | Focus rings, subtle glow highlights |
| `--border-subtle` | `rgba(167, 139, 250, 0.16)` | `rgba(109, 40, 217, 0.14)` | Card and divider hairlines |
| `--text-primary` | `#F5F3FF` | `#170F2E` | Primary headings & copy |
| `--text-muted` | `#A79AC7` | `#5E547A` | Labels, timestamps, metadata |

## 2. Layout & Navigation

- **Responsive Breakpoints:** Desktop (`>=1280px`), Tablet (`768px–1279px`), Mobile (`<768px` with collapsible drawer navigation).
- **App Shell:** Left collapsible sidebar (grouped by Core, AI Engine, Operations, Governance, Tools), top utility bar (global AI status pill, theme toggle, notifications bell, active user menu), and main content viewport.
- **Reusable Primitives:** `Button`, `Card`, `Badge`, `DataTable`, `Modal`, `Dropdown`, `Input`/`Select`/`Textarea`, `Toast`, `Skeleton`/`Spinner`, `EmptyState`, `ErrorBanner`.

## 3. Honesty & Interaction Rules

1. Every interactive button must trigger a real state transition, navigation, validation, or API call.
2. During Phase 1 (before backend integration), any simulated/demo data must show a clear **"Demo Data (Local Preview)"** badge.
3. Never trigger fake success toasts for unimplemented backend operations.
4. Keep animations subtle and purposeful (avoid distracting pulse/bounce loops).
