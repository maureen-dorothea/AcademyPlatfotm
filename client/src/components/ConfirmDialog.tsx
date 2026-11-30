import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  consequence: string;
  confirmLabel: string;
  cancelLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  consequence,
  confirmLabel,
  cancelLabel = 'Batal',
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-300 bg-[#FFFFFF] p-6">
        <div className="flex items-start gap-3">
          <AlertTriangle size={20} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[#7A1C24]" />
          <div className="space-y-2">
            <h2 id="confirm-dialog-title" className="text-lg font-semibold text-[#0F172A]">
              {title}
            </h2>
            <p className="text-sm leading-relaxed text-[#334155]">{consequence}</p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[44px] rounded-md border border-slate-300 bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className="min-h-[44px] rounded-md bg-[#7A1C24] px-4 py-2 text-sm font-medium text-[#FFFFFF] hover:opacity-90 disabled:opacity-50"
          >
            {loading ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
