# 001 — Remove animation from keyboard shortcuts overlay

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: HIGH
- **Category**: Purpose & frequency
- **Estimated scope**: 1 file, 1 line

## Problem

The keyboard shortcuts overlay in `src/components/PlayerView.jsx:1741` is triggered by pressing `?` (a high-frequency keyboard action) and uses `animate-fade-in` (500ms keyframe with `translateY(10px)`):

```jsx
{/* src/components/PlayerView.jsx:1740-1742 — current */}
{showShortcuts && (
  <div className="absolute inset-0 bg-black/80 z-40 flex items-center justify-center p-6 animate-fade-in">
    <div className="linear-panel p-6 max-w-sm w-full flex flex-col gap-4 relative text-fg">
```

Keyboard-initiated overlays hit repeatedly should appear instantaneously; a 500ms slide-up makes the shortcut feel sluggish.

## Target

The shortcuts overlay renders immediately with zero entrance animation:

```jsx
{/* target */}
{showShortcuts && (
  <div className="absolute inset-0 bg-black/80 z-40 flex items-center justify-center p-6">
    <div className="linear-panel p-6 max-w-sm w-full flex flex-col gap-4 relative text-fg">
```

## Repo conventions to follow

- Instantaneous state overlays in `PlayerView.jsx` (such as `showCategoryDropdown` at `src/components/PlayerView.jsx:1982`) omit `animate-fade-in`.

## Steps

1. Open `src/components/PlayerView.jsx` and locate line `1741`.
2. Remove `animate-fade-in` from the `showShortcuts` backdrop `div` className.

## Boundaries

- Do NOT touch any other overlays in `PlayerView.jsx` (`isInitialLoading`, `isBuffering`, `videoError`).
- Do NOT change markup or shortcut key bindings.
- Do NOT add new dependencies.
- If line `1741` does not match the excerpt above, STOP and report instead of improvising.

## Verification

- **Mechanical**: Run `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: Open a video in `PlayerView`, press `?` repeatedly to toggle the shortcuts overlay, and confirm:
  - The overlay appears and disappears on the very next frame with zero fade or vertical slide.
- **Done when**: `animate-fade-in` is absent from the `showShortcuts` container and build/lint pass.
