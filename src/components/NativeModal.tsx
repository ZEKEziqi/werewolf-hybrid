"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface NativeModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}

/**
 * Native HTML <dialog> modal following modern web standards:
 * - Uses showModal() for top-layer, inert background, focus containment, and native Esc dismissal.
 * - Does not add redundant role="dialog" or aria-modal attributes.
 * - Resets dialog.returnValue on close to avoid stale return value leaks.
 */
export function NativeModal({
  open,
  onClose,
  title,
  wide = false,
  children,
}: NativeModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    const handleClose = () => {
      el.returnValue = "";
      onClose();
    };
    el.addEventListener("close", handleClose);
    return () => el.removeEventListener("close", handleClose);
  }, [onClose]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      style={wide ? { maxWidth: "min(94vw, 48rem)" } : undefined}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <h1 id={titleId} className="text-base font-semibold text-amber-100">
          {title}
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="关闭弹窗"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="scroller max-h-[75dvh] overflow-y-auto px-5 py-4">
        {children}
      </div>
    </dialog>
  );
}
