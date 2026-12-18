import { type FormEvent, useId, useState } from "react";
import { ChevronRight, LoaderCircle } from "lucide-react";

import { crashReportGateway } from "@/gateway/crash-report-gateway";
import type { PendingCrashResponse } from "@/gen/crash_reports";
import { emailAccepted } from "@/lib/email";
import { cn } from "@/lib/utils";
import {
  EmailField,
  fieldError,
  fieldHint,
  fieldLabel,
  ModalDialog,
  primaryButton,
  secondaryButton,
  textField,
} from "./modal-dialog";

type Status = "asking" | "sending" | "failed" | "refused" | "sent" | "sent-without-files";

/** Asks whether to send the crash of an earlier launch to Drover. */
export function CrashDialog({ crash, onClose }: { crash: PendingCrashResponse; onClose: () => void }) {
  const id = useId();
  const [comment, setComment] = useState("");
  const [email, setEmail] = useState("");
  const [includeLog, setIncludeLog] = useState(false);
  const [includeDump, setIncludeDump] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [status, setStatus] = useState<Status>("asking");
  const sending = status === "sending";
  const canSend = emailAccepted(email) && !sending;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    setStatus("sending");
    try {
      const result = await crashReportGateway.send({
        comment: comment.trim(),
        email: email.trim(),
        includeLog,
        includeDump,
      });
      setStatus(result === "sent" || result === "sent-without-files" || result === "refused" ? result : "failed");
    } catch {
      setStatus("failed");
    }
  }

  async function decline() {
    setStatus("sending");
    try {
      await crashReportGateway.decline();
    } finally {
      onClose();
    }
  }

  if (status === "sent" || status === "sent-without-files" || status === "refused") {
    return (
      <ModalDialog
        title={status === "refused" ? "The report couldn’t be sent." : "Thanks for the report!"}
        busy={false}
        onClose={onClose}
      >
        <div className="px-4 pb-4">
          {status === "sent-without-files" ? (
            <p role="status" className="mt-1 text-[12px] text-muted-foreground">
              Report sent. Files couldn’t be attached.
            </p>
          ) : null}
          <div className="mt-4 flex justify-end">
            <button type="button" autoFocus onClick={onClose} className={primaryButton}>Done</button>
          </div>
        </div>
      </ModalDialog>
    );
  }

  return (
    <ModalDialog title="MōStats ran into a problem last time. Send a report?" busy={sending} onClose={onClose}>
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-3 px-4 pb-4 pt-3">
        <div className="space-y-1.5">
          <label htmlFor={`${id}-comment`} className={fieldLabel}>What were you doing? (optional)</label>
          <textarea
            id={`${id}-comment`}
            autoFocus
            rows={3}
            maxLength={1000}
            value={comment}
            disabled={sending}
            onChange={(event) => setComment(event.target.value)}
            className={cn(textField, "resize-none py-2")}
          />
        </div>

        <EmailField value={email} onChange={setEmail} disabled={sending} />

        {crash.hasLog ? (
          <Checkbox
            label="Include log"
            note="May contain personal data"
            checked={includeLog}
            disabled={sending}
            onChange={setIncludeLog}
          />
        ) : null}
        {crash.hasDump ? (
          <Checkbox
            label="Include crash dump"
            note="A copy of part of the app’s memory. May contain personal data"
            checked={includeDump}
            disabled={sending}
            onChange={setIncludeDump}
          />
        ) : null}

        <div className="space-y-1.5">
          <button
            type="button"
            aria-expanded={showDetails}
            aria-controls={`${id}-details`}
            onClick={() => setShowDetails((shown) => !shown)}
            className="-ml-1 flex items-center gap-1 rounded-md px-1 text-[12px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
          >
            <ChevronRight
              className={cn("h-3.5 w-3.5 transition-transform", showDetails && "rotate-90")}
              strokeWidth={2}
              aria-hidden="true"
            />
            Show details
          </button>
          {showDetails ? (
            <div id={`${id}-details`} className="space-y-1.5">
              <pre className="max-h-40 overflow-auto rounded-lg border border-border bg-muted/40 p-2 font-mono text-[10px] leading-snug text-muted-foreground">
                {crash.reportJson}
              </pre>
              <p className={fieldHint}>May contain file names or other personal data</p>
            </div>
          ) : null}
        </div>

        {status === "failed" ? (
          <p role="alert" className={fieldError}>The report couldn’t be sent. Check your connection and try again.</p>
        ) : null}

        <div className="flex items-center justify-end gap-1 pt-1">
          <button type="button" disabled={sending} onClick={() => void decline()} className={secondaryButton}>
            Don’t Send
          </button>
          <button type="submit" disabled={!canSend} className={primaryButton}>
            {sending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {status === "failed" ? "Try Again" : "Send"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

function Checkbox({
  label,
  note,
  checked,
  disabled,
  onChange,
}: {
  label: string
  note: string
  checked: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="flex items-start gap-2">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-foreground"
      />
      <span className="space-y-0.5">
        <span className="block text-[12px] font-medium">{label}</span>
        <span className={cn("block", fieldHint)}>{note}</span>
      </span>
    </label>
  );
}
