# 007 — GPU-accelerate volume slider and polish popovers/modals

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: LOW
- **Category**: Missed opportunities
- **Estimated scope**: 3 files, ~25 lines

## Problem

1. `src/components/PlayerView.jsx:1834-1837` animates `width` (`0px` → `72px`) on hover for the volume slider, triggering layout every frame.
2. `src/components/PlayerView.jsx:1884` (quality menu) and `1983` (category dropdown) appear instantaneously without a trigger-anchored scale entrance.
3. Modal overlays in `src/App.jsx:486,503` and `src/components/ProfileView.jsx:350` use `animate-fade-in` (`translateY(10px)`) instead of a centered `scale(0.96)` + `opacity` entrance.

## Target

- Volume slider uses `transform: scaleX(0)` → `scaleX(1)` with `transform-origin: left` and `opacity` (`160ms cubic-bezier(0.23, 1, 0.32, 1)`).
- Quality and category popovers use `origin-bottom-right` / `origin-top-left` with `scale(0.96)` → `scale(1)` + `opacity` over `150ms`.
- Modal panels use `initial={{ opacity: 0, scale: 0.96 }}` → `animate={{ opacity: 1, scale: 1 }}` (`180ms`, `[0.23, 1, 0.32, 1]`) with `transform-origin: center`.

## Repo conventions to follow

- `src/App.jsx` already has `LazyMotion` (`domMax`) configured, so `m.div` from `motion/react` works in any component.

## Steps

1. In `src/components/PlayerView.jsx:1834-1837`, replace the animated `width` style with a fixed `w-[72px]` container whose inner wrapper transitions `transform` (`scaleX(0)` / `scaleX(1)`, `origin-left`) and `opacity` over `160ms`.
2. Wrap the quality menu (`PlayerView.jsx:1884`) and category dropdown (`PlayerView.jsx:1983`) in `AnimatePresence` + `m.div` with `initial={{ opacity: 0, scale: 0.96 }}` and `origin-bottom-right` / `origin-top-left`.
3. Update the `isFetching` / `fetchError` modals (`App.jsx:486,503`) and avatar modal (`ProfileView.jsx:350`) to animate `opacity` + `scale(0.96)` → `1` centered.

## Boundaries

- Do NOT touch keyboard-triggered `showShortcuts` (covered by Plan `001`).
- Do NOT add new dependencies.

## Verification

- **Mechanical**: `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: Hover the volume icon, open the quality/category menus, and open the avatar modal; in DevTools Animations panel at 10% speed, confirm popovers scale from their trigger corners and modals scale from center.
- **Done when**: Volume slider no longer animates `width` and popovers/modals have `scale(0.96)` entrances.
