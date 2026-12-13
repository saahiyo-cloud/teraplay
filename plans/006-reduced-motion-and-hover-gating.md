# 006 — Add prefers-reduced-motion CSS fallback and hover-device gating

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: MEDIUM
- **Category**: Accessibility
- **Estimated scope**: 2 files, ~20 lines

## Problem

1. `src/index.css` defines CSS keyframe animations (`fadeIn`, `hudPing`, `latencyTick`) with no `@media (prefers-reduced-motion: reduce)` rule, so users with reduced motion enabled still receive `translateY` / `scale` movement on CSS-animated elements.
2. Hover scale classes (`group-hover:scale-105` in `src/components/VideoCard.jsx:132`, `group-hover:scale-110` in `src/components/ShareModal.jsx:176`) fire on touch taps because they are not gated behind `@media (hover: hover) and (pointer: fine)`.

## Target

In `src/index.css`:

```css
/* target */
@media (prefers-reduced-motion: reduce) {
  .animate-fade-in {
    animation: fadeOnly 200ms ease forwards;
  }
  .animate-hud-ping,
  .animate-latency-tick {
    animation: none;
  }
}

@keyframes fadeOnly {
  from { opacity: 0; }
  to { opacity: 1; }
}

@media (hover: hover) and (pointer: fine) {
  .hover-scale-subtle:hover {
    transform: scale(1.04);
  }
}
```

## Repo conventions to follow

- `src/App.jsx:583` already wraps the React tree in `<MotionConfig reducedMotion="user">` for `motion/react` components; this plan brings CSS animations and hover transforms to parity.

## Steps

1. Add the `@media (prefers-reduced-motion: reduce)` block and `@keyframes fadeOnly` to `src/index.css` after `@keyframes latencyTick`.
2. Add the `@media (hover: hover) and (pointer: fine)` `.hover-scale-subtle` utility in `src/index.css`.
3. In `src/components/VideoCard.jsx:132` and `src/components/ShareModal.jsx:176`, replace `group-hover:scale-105` / `group-hover:scale-110` with `hover-scale-subtle` (or Tailwind `[@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-105`).

## Boundaries

- Do NOT remove opacity feedback under `prefers-reduced-motion: reduce` (keep `fadeOnly` at `200ms ease`).
- Do NOT remove `animate-spin` on loading spinners.

## Verification

- **Mechanical**: `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: In Chrome DevTools Rendering panel, toggle `Emulate CSS media feature prefers-reduced-motion: reduce`, navigate between views, and confirm elements fade in without vertical movement.
- **Done when**: Reduced-motion CSS rule and hover-device gating are in place and build passes.
