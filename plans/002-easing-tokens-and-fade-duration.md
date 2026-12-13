# 002 — Add shared easing/duration tokens and tighten fadeIn

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: HIGH
- **Category**: Easing & duration / Cohesion & tokens
- **Estimated scope**: 1 file, ~15 lines

## Problem

`src/index.css:39-47` defines `--animate-fade-in` with a 500ms duration and `10px` vertical travel, and the file has no shared `--ease-out` or `--duration-*` CSS tokens:

```css
/* src/index.css:39-47 — current */
  --animate-fade-in: fadeIn 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  --animate-hud-ping: hudPing 0.5s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  --animate-latency-tick: latencyTick 0.12s ease-out forwards;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(10px); }
  to { opacity: 1; transform: translateY(0); }
}
```

500ms exceeds the 300ms UI duration budget and is applied to every view root (`HomeView`, `DiscoverView`, `LibraryView`, `HistoryView`, `ProfileView`, `SettingsView`, `FilesView`), making route switches feel heavy.

## Target

Shared motion tokens in `:root` / `@theme` and a crisp 180ms `ease-out` entrance:

```css
/* target in @theme / :root */
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
--duration-fast: 150ms;
--duration-base: 180ms;

--animate-fade-in: fadeIn 180ms cubic-bezier(0.23, 1, 0.32, 1) forwards;
--animate-hud-ping: hudPing 350ms cubic-bezier(0.23, 1, 0.32, 1) forwards;
--animate-latency-tick: latencyTick 120ms cubic-bezier(0.23, 1, 0.32, 1) forwards;

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
```

## Repo conventions to follow

- Design tokens are defined in `src/index.css` under `@theme` (lines `8-42`) and `:root, .dark` (lines `67-97`).

## Steps

1. In `src/index.css` inside `@theme`, add `--ease-out`, `--ease-in-out`, `--duration-fast`, and `--duration-base`.
2. Update `--animate-fade-in` to `fadeIn 180ms cubic-bezier(0.23, 1, 0.32, 1) forwards`, `--animate-hud-ping` to `hudPing 350ms cubic-bezier(0.23, 1, 0.32, 1) forwards`, and `--animate-latency-tick` to `latencyTick 120ms cubic-bezier(0.23, 1, 0.32, 1) forwards`.
3. Update `@keyframes fadeIn` `from` transform from `translateY(10px)` to `translateY(4px)`.

## Boundaries

- Do NOT modify color, radius, or font tokens in `src/index.css`.
- Do NOT add new dependencies.

## Verification

- **Mechanical**: `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: Switch between Home, Discover, Library, and Settings; in DevTools Animations panel at 10% speed, confirm view entrances complete in 180ms with a subtle 4px settle.
- **Done when**: Shared `--ease-*` and `--duration-*` tokens exist in `src/index.css` and `--animate-fade-in` is 180ms.
