import React from 'react';
import { ChevronDown } from 'kubai-icons-react';

export default function LoadMore({
  visibleCount,
  totalItems,
  stepSize = 16,
  onLoadMore,
  itemLabel = 'videos',
}) {
  if (totalItems <= stepSize && visibleCount >= totalItems) return null;

  const shown = Math.min(visibleCount, totalItems);
  const remaining = Math.max(0, totalItems - shown);
  const nextBatch = Math.min(stepSize, remaining);

  if (remaining === 0) {
    return (
      <div className="mt-8 pt-5 border-t border-custom-border flex items-center justify-center select-none">
        <span className="text-[12px] font-mono text-ink-tertiary">
          Showing all {totalItems} {itemLabel}
        </span>
      </div>
    );
  }

  return (
    <div className="mt-8 pt-5 border-t border-custom-border flex flex-col sm:flex-row items-center justify-between gap-3 select-none">
      <div className="text-[12px] font-mono text-muted">
        Showing <span className="text-fg font-medium">{shown}</span> of{' '}
        <span className="text-fg font-medium">{totalItems}</span> {itemLabel}
      </div>

      <button
        type="button"
        onClick={onLoadMore}
        className="linear-btn-secondary h-9 px-5 rounded-full text-[13px] font-medium flex items-center gap-2 cursor-pointer"
      >
        <span>Load {nextBatch} more</span>
        <ChevronDown size={14} className="text-muted" trigger="parent" />
      </button>
    </div>
  );
}
