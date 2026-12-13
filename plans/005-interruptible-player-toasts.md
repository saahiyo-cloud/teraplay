# 005 — Make PlayerView toast stack interruptible with AnimatePresence

- **Status**: TODO
- **Commit**: 274032e
- **Severity**: MEDIUM
- **Category**: Interruptibility
- **Estimated scope**: 1 file, ~20 lines

## Problem

`src/components/PlayerView.jsx:2106-2116` renders its toast notification stack with CSS keyframe `animate-fade-in`:

```jsx
{/* src/components/PlayerView.jsx:2106-2116 — current */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2 pointer-events-none">
        {toasts.map(toast => (
          <div
            key={toast.id}
            className="linear-panel flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-medium text-fg animate-fade-in pointer-events-auto"
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${toast.type === 'error' ? 'bg-rose-400' : toast.type === 'info' ? 'bg-accent' : 'bg-semantic-success'}`} />
            {toast.message}
          </div>
        ))}
      </div>
```

CSS `@keyframes` restart from zero and pop out abruptly when toasts stack or dismiss.

## Target

Wrap the toast list in `AnimatePresence` and render each toast with `m.div` (`motion/react`), matching `DiscoverView.jsx:272`:

```jsx
{/* target */}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map(toast => (
            <m.div
              key={toast.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.96 }}
              transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="linear-panel flex items-center gap-2.5 px-3.5 py-2.5 text-[13px] font-medium text-fg pointer-events-auto"
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${toast.type === 'error' ? 'bg-rose-400' : toast.type === 'info' ? 'bg-accent' : 'bg-semantic-success'}`} />
              {toast.message}
            </m.div>
          ))}
        </AnimatePresence>
      </div>
```

## Repo conventions to follow

- `src/components/DiscoverView.jsx:272-290` uses `m, AnimatePresence` from `motion/react` for its toast stack.

## Steps

1. Import `{ m, AnimatePresence } from 'motion/react'` at the top of `src/components/PlayerView.jsx`.
2. Wrap `toasts.map(...)` at line `2107` in `<AnimatePresence initial={false}>` and replace the toast `<div>` with `<m.div>` using the target `initial`/`animate`/`exit`/`transition` props, removing `animate-fade-in`.

## Boundaries

- Do NOT modify `showToast` state logic or timeout durations.
- Do NOT add new dependencies (`motion` is already installed).

## Verification

- **Mechanical**: `npm run lint` (0 errors) and `npm run build` (exit code 0).
- **Feel check**: Trigger multiple actions in `PlayerView` rapidly (e.g., Favorite, Copy Link, Category change) and confirm toasts enter and exit smoothly without jumping.
- **Done when**: `PlayerView` toasts use `AnimatePresence` + `m.div` and build passes.
