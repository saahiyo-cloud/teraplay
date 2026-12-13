# Animation Improvement Plans

Audit baseline commit: `274032e`

| # | Title | Severity | Status | File |
| --- | --- | --- | --- | --- |
| 001 | Remove animation from keyboard shortcuts overlay | HIGH | DONE | [001-remove-shortcuts-animation.md](001-remove-shortcuts-animation.md) |
| 002 | Add shared easing/duration tokens and tighten fadeIn | HIGH | DONE | [002-easing-tokens-and-fade-duration.md](002-easing-tokens-and-fade-duration.md) |
| 003 | Replace transition-all with explicit GPU/color properties | HIGH | DONE | [003-replace-transition-all.md](003-replace-transition-all.md) |
| 004 | Remove main-thread layout prop from VideoCard grid items | MEDIUM | DONE | [004-remove-videocard-layout-prop.md](004-remove-videocard-layout-prop.md) |
| 005 | Make PlayerView toast stack interruptible with AnimatePresence | MEDIUM | DONE | [005-interruptible-player-toasts.md](005-interruptible-player-toasts.md) |
| 006 | Add prefers-reduced-motion CSS fallback and hover-device gating | MEDIUM | DONE | [006-reduced-motion-and-hover-gating.md](006-reduced-motion-and-hover-gating.md) |
| 007 | GPU-accelerate volume slider and polish popovers/modals | LOW | DONE | [007-player-volume-popovers-and-modals.md](007-player-volume-popovers-and-modals.md) |

## Recommended Execution Order

1. `002` (adds `--ease-out` and `--duration-*` tokens first)
2. `001`, `003`, `004` (high-leverage feel & performance fixes; independent of each other)
3. `005`, `006`, `007` (interruptibility, accessibility, and missed opportunities; `006` builds on `002`'s CSS keyframes)
