import React from 'react';
import { TriangleAlert } from 'kubai-icons-react/duotone';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

/**
 * Reusable confirmation dialog that matches the app's glass-card UI using shadcn/ui.
 *
 * Props:
 *  - isOpen        {boolean}   Whether the dialog is visible
 *  - onConfirm     {function}  Called when the user clicks the confirm button
 *  - onCancel      {function}  Called when the user clicks Cancel or the backdrop/X
 *  - title         {string}    Dialog heading
 *  - message       {string}    Body text
 *  - confirmLabel  {string}    Confirm button label (default: "Confirm")
 *  - danger        {boolean}   If true, the confirm button uses rose/red styling (default: true)
 */
export default function ConfirmDialog({
  isOpen,
  onConfirm,
  onCancel,
  title = 'Are you sure?',
  message = '',
  confirmLabel = 'Confirm',
  danger = true,
}) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onCancel(); }}>
      <DialogContent 
        showCloseButton={true} 
        className="linear-panel p-6 max-w-sm w-full flex flex-col gap-5 bg-surface"
      >
        {/* Icon + heading */}
        <div className="flex items-center gap-3 pr-6">
          <div className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${danger ? 'bg-rose-500/10 border border-rose-500/20 text-rose-400' : 'bg-accent-muted border border-accent/25 text-accent'}`}>
            <TriangleAlert size={18} trigger="parent" />
          </div>
          <DialogTitle className="text-[16px] font-semibold text-fg leading-snug">
            {title}
          </DialogTitle>
        </div>

        {/* Message */}
        {message && (
          <p className="text-[13px] text-muted leading-relaxed">{message}</p>
        )}

        {/* Actions */}
        <div className="flex gap-2.5 mt-1">
          <Button
            variant="outline"
            onClick={onCancel}
            className="flex-1 py-2 h-auto rounded-md border border-custom-border bg-surface-elevated hover:bg-surface-3 text-fg font-medium text-[13px] transition-colors cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            onClick={onConfirm}
            className={`flex-1 py-2 h-auto rounded-md font-medium text-[13px] transition-colors cursor-pointer ${
              danger
                ? 'bg-rose-500/10 border border-rose-500/25 hover:bg-rose-500/20 text-rose-400'
                : 'bg-accent hover:bg-accent-hover text-white'
            }`}
          >
            {confirmLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
