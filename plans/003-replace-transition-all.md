# 003 — Replace transition-all with explicit GPU/color properties

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: HIGH
- **Category**: Performance
- **Estimated scope**: 5 files, 9 occurrences

## Problem

`transition-all` animates unintended layout and paint properties off-GPU across interactive controls:

- `src/App.jsx:413`: `transition-all duration-200` on `<main>` (only `margin-left` changes on sidebar collapse)
- `src/components/HomeView.jsx:123`: `transition-all` on URL input container
- `src/components/VideoCard.jsx:132,140,150,161,170`: `transition-all` on thumbnail image and card overlay action buttons
- `src/components/ShareModal.jsx:176`: `transition-all duration-200` on social share buttons
- `src/components/SettingsView.jsx:212`: `transition-all duration-200` on theme mode buttons

## Target

Every occurrence transitions only the properties that actually change, using `150ms–200ms` and `cubic-bezier(0.23, 1, 0.32, 1)` (`var(--ease-out)`):

- `App.jsx:413` → `transition-[margin-left] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]`
- `HomeView.jsx:123` → `transition-[border-color,box-shadow] duration-150`
- `VideoCard.jsx:132` → `transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]`
- `VideoCard.jsx:140,150,161,170` → `transition-[opacity,background-color,border-color,color,transform] duration-150`
- `ShareModal.jsx:176` → `transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]`
- `SettingsView.jsx:212` → `transition-colors duration-150`

## Repo conventions to follow

- `src/components/Sidebar.jsx:38` uses `transition-colors` on navigation items instead of `transition-all`.

## Steps

1. Update `src/App.jsx:413` from `transition-all duration-200` to `transition-[margin-left] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]`.
2. Update `src/components/HomeView.jsx:123` from `transition-all` to `transition-[border-color,box-shadow] duration-150`.
3. Update `src/components/VideoCard.jsx` lines `132, 140, 150, 161, 170` to explicit `transition-[transform,opacity]` / `transition-[opacity,background-color,border-color,color,transform]`.
4. Update `src/components/ShareModal.jsx:176` from `transition-all duration-200` to `transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)]`.
5. Update `src/components/SettingsView.jsx:212` from `transition-all duration-200` to `transition-colors duration-150`.

## Boundaries

- Do NOT alter layout classes, padding, or colors.
- Do NOT add new dependencies.

## Verification

- **Mechanical**: `npm run lint` (0 errors), `npm run build` (exit code 0), and grep `src/` for `transition-all` confirming the 5 files above have 0 remaining matches.
- **Feel check**: Collapse/expand the sidebar and hover video cards; confirm smooth composited transitions with no layout jitter.
- **Done when**: All 9 `transition-all` instances in the 5 files are replaced and build passes.
