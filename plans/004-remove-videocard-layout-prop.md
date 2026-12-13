# 004 — Remove main-thread layout prop from VideoCard grid items

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: MEDIUM
- **Category**: Performance
- **Estimated scope**: 1 file, 10 lines

## Problem

`src/components/VideoCard.jsx:98-107` applies `layout` on every card in `HomeView`, `LibraryView`, and `DiscoverView`:

```jsx
{/* src/components/VideoCard.jsx:98-107 — current */}
    <m.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{
        duration: 0.18,
        ease: 'easeOut',
        layout: { type: 'tween', duration: 0.2, ease: [0.4, 0, 0.2, 1] }
      }}
```

In `motion` v12, `layout` runs FLIP measurements on the main thread for every card in the grid whenever the container resizes or items mount/unmount.

## Target

Remove `layout` from `VideoCard`, keep a fast `180ms` entrance using the `--ease-out` curve (`[0.23, 1, 0.32, 1]`), and remove the `layout` transition key:

```jsx
{/* target */}
    <m.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 4 }}
      transition={{
        duration: 0.18,
        ease: [0.23, 1, 0.32, 1]
      }}
```

## Repo conventions to follow

- `src/components/DiscoverView.jsx:272` animates toast items with `initial`/`animate`/`exit` without `layout` on every grid sibling.

## Steps

1. Open `src/components/VideoCard.jsx` at lines `98-107`.
2. Remove the `layout` prop and the `layout: { ... }` transition entry.
3. Update `ease: 'easeOut'` to `ease: [0.23, 1, 0.32, 1]` and `y: 6` to `y: 4`.

## Boundaries

- Do NOT remove `AnimatePresence` from `HomeView`, `LibraryView`, or `DiscoverView`.
- Do NOT touch card markup or click handlers.

## Verification

- **Mechanical**: `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: Switch category filters in `LibraryView` and `DiscoverView` with 20+ cards; confirm instant filtering without main-thread frame drops.
- **Done when**: `layout` is removed from `VideoCard.jsx` and build passes.
