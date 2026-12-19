# CLAUDE.md

This file gives Claude Code context about the project.

## Project Overview

- Project name: Eason Site
- One-line description: Eason Chen's personal site — a light "annotated drafting sheet" theme (grid paper, navy ink, cobalt accent, yellow highlighter marks). A profile page built from his resume (with a side rail for its sections) plus notes pages (System Design, Frontend System Design, API Design, AI Workflow).
- Tech stack: React 19 + Vite + TypeScript, Framer Motion, CSS Modules, three.js (3D backdrop + hero stack model)

## Directory Structure

```
src/pages/       one file per route: HomePage (profile), SystemDesignPage,
                 FrontendDesignPage, ApiDesignPage and AiWorkflowPage (lazy-loaded notes)
src/components/  one folder per component, each with a .tsx and a co-located
                 .module.css. Notes/ holds the shared notes layout + block renderer;
                 ScaleDiagram/ is the step-by-step architecture SVG; DraftingScene/ is
                 the three.js backdrop (createScene.ts is loaded as a lazy chunk); StackModel/
                 is the hero's interactive 3D stack model
src/data/        typed content — resume facts (profile, platforms, projects, experience,
                 skills, credentials) and notes content (systemDesign,
                 frontendDesign, apiDesign, aiWorkflow, using the Block model in notes.ts). Content lives
                 here, not in components
src/hooks/       useReducedMotion, useHashRoute, useActiveSection, useScrollToSection, useTilt
src/routes.ts    route table + hrefFor() link builder
src/styles/      tokens.css (design tokens as CSS custom properties) + global.css
public/          static assets served as-is
scripts/shot.py  visual check: `python scripts/shot.py <url> <section-id>` screenshots
                 one section at desktop + mobile width and prints overflow/tap-target/
                 console-error checks (Playwright + local Chrome)
```

## Code Style

- TypeScript, function components with hooks (no class components).
- ESLint + Prettier for formatting; run `npm run lint` before committing.
- Prefer functional, declarative patterns; keep components small and single-purpose.

## Architecture Notes

- Client-rendered via Vite (no SSR/server framework).
- Routing is a tiny hash router (`useHashRoute`), not a library: `#/`, `#/system-design`, `#/frontend-system-design`, `#/api-design`, `#/ai-workflow`, with deep links to sections as `#/<page>/<section-id>`. Hashes that don't start with `#/` (e.g. the skip link) leave the route alone. Hash routing means no server rewrite rules are needed. Add a page by adding it to `routes.ts`, `TITLES` in `App.tsx`, and a lazy import.
- Notes text supports `==phrase==` for a highlighter mark and backticks for inline code (rendered by `Marked`); a `code` block holds multi-line samples. Notes content must be paraphrased, never copied verbatim from the source book/site. The pages don't cite sources, so the text must not refer to them ("the book", "the guide"). The frontend page covers principles only, with no interview-prep content.
- Fonts are self-hosted via @fontsource: Bricolage Grotesque (display), IBM Plex Sans (body), IBM Plex Mono (labels/data).
- Design tokens (color, type scale, spacing, easing) live in `src/styles/tokens.css` as CSS custom properties — reference these instead of hardcoding values.
- Motion is done via Framer Motion; every animated component takes a `reducedMotion: boolean` prop from `useReducedMotion` and must degrade to static/instant when true.
- 3D: `DraftingScene` draws a fixed WebGL backdrop (perspective grid floor + floating AI motifs: neural nets with travelling signals, embedding point clouds, attention heatmaps, token streams) whose camera follows scroll and the mouse. It sets `html[data-scene='3d']` once drawn, which hides the CSS grid; without WebGL the CSS grid stays. Reduced motion renders one still frame. Scene colours are hardcoded in `createScene.ts` and must track `tokens.css`. `useTilt` leans sheets toward the mouse via the standalone CSS `rotate` property so it doesn't fight Framer Motion's `transform`; the parent list needs `perspective`.
- Hero model: `StackModel` renders the stack from `src/data/stack.ts` with three.js (`createStackModel.ts`, a lazy chunk) under an SVG/HTML overlay. The three.js module reports projected layer anchors each frame (`onFrame`) and the React side positions the callouts/pins by writing DOM transforms directly, not via state. Modes: `callouts` (stage >= 560px), `pins`, `list` (no WebGL). Model colours are hardcoded and must track `tokens.css`.
- Platform/project cards enter with a `rotateX` flip-up hinged at the bottom; `main { overflow-x: clip }` in `global.css` stops their projected bounds from causing horizontal scroll.
- Installed skills (`.claude/skills/`), consult before making related changes:
  - `frontend-design` — visual/design decisions
  - `vercel-react-best-practices` — React performance patterns
  - `react-patterns`, `react-testing`, `react-performance` — from affaan-m/ECC
  - `web-design-guidelines` — Vercel Labs Web Interface Guidelines compliance checklist

## Testing Strategy

- Not yet set up (no test runner installed). When added, use Vitest + React Testing Library per the `react-testing` skill, with tests colocated next to components (`Component.test.tsx`).

## Notes / Restrictions

- This is a small personal site — avoid over-engineering (no unnecessary state management libraries, routing frameworks, etc. unless the site grows to need them).
