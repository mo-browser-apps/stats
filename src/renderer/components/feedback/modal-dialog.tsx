import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";

import { emailAccepted } from "@/lib/email";
import { cn } from "@/lib/utils";

/*
 * The shell, fields and buttons the feedback form and the crash dialog share,
 * so both read as one family inside the compact window.
 */

export const fieldLabel = "text-[12px] font-medium";
export const fieldHint = "text-[11px] text-muted-foreground";
export const fieldError = "text-[11px] text-destructive";

export const textField =
  "block w-full rounded-lg border border-border bg-muted/40 px-3 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50";

const button =
  "flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-medium transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40";
export const primaryButton = cn(button, "bg-foreground text-background enabled:hover:bg-foreground/90");
export const secondaryButton = cn(button, "text-foreground enabled:hover:bg-muted/60");

/**
 * A native modal dialog that fits the window and scrolls inside it. Escape and
 * the close button call `onClose` unless `busy`.
 */
export function ModalDialog({
  title,
  busy,
  onClose,
  children,
}: {
  title: string
  busy: boolean
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      className="no-drag fixed inset-0 m-auto max-h-[calc(100vh-24px)] w-[calc(100vw-24px)] overflow-y-auto rounded-xl border border-border bg-popover p-0 text-popover-foreground shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <h2 id={titleId} className="pt-1 text-[14px] font-semibold leading-snug">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label="Close"
          title="Close"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground disabled:opacity-40"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** The optional email field: checked against what Drover accepts once the user leaves it. */
export function EmailField({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  const id = useId();
  const [left, setLeft] = useState(false);
  const invalid = left && !emailAccepted(value);

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={fieldLabel}>Email (optional)</label>
      <input
        id={id}
        type="email"
        value={value}
        disabled={disabled}
        spellCheck={false}
        autoComplete="email"
        placeholder="you@example.com"
        aria-invalid={invalid}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
        onBlur={() => setLeft(true)}
        className={cn(textField, "h-9")}
      />
      <p id={`${id}-hint`} className={invalid ? fieldError : fieldHint}>
        {invalid ? "Enter a valid email address." : "Only used to reply to you."}
      </p>
    </div>
  );
}
