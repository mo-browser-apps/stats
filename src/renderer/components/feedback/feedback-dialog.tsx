import { type FormEvent, useId, useState } from "react";
import { LoaderCircle, Paperclip, X } from "lucide-react";

import { SegmentedControl, type SegmentedOption } from "@/components/ui/segmented-control";
import { feedbackGateway } from "@/gateway/feedback-gateway";
import type { FeedbackAttachment } from "@/gen/feedback";
import { emailAccepted } from "@/lib/email";
import { cn } from "@/lib/utils";
import {
  EmailField,
  fieldError,
  fieldLabel,
  ModalDialog,
  primaryButton,
  secondaryButton,
  textField,
} from "./modal-dialog";

// Drover's limits; main checks them again before sending.
const MAX_TEXT_LENGTH = 5000;
const MAX_ATTACHMENTS = 10;
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

type Category = "bug" | "feature" | "question" | "other";

const CATEGORIES: ReadonlyArray<SegmentedOption<Category | "">> = [
  { value: "bug", label: "Bug" },
  { value: "feature", label: "Feature" },
  { value: "question", label: "Question" },
  { value: "other", label: "Other" },
];

type Status = "editing" | "sending" | "failed" | "sent" | "sent-without-files";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const unsendable = (file: FeedbackAttachment) => file.size === 0 || file.size > MAX_ATTACHMENT_BYTES;

/** Why the attached files can't be sent, or an empty string. */
function attachmentProblem(files: FeedbackAttachment[]): string {
  const tooLarge = files.filter((file) => file.size > MAX_ATTACHMENT_BYTES);
  if (tooLarge.length === 1) return `“${tooLarge[0].name}” is larger than 20 MB. Remove it to send.`;
  if (tooLarge.length > 1) return `${tooLarge.length} files are larger than 20 MB. Remove them to send.`;
  const empty = files.filter((file) => file.size === 0);
  if (empty.length === 1) return `“${empty[0].name}” is empty. Remove it to send.`;
  if (empty.length > 1) return `${empty.length} files are empty. Remove them to send.`;
  const extra = files.length - MAX_ATTACHMENTS;
  return extra > 0 ? `You can attach up to ${MAX_ATTACHMENTS} files. Remove ${extra} to send.` : "";
}

/** Help > Send Feedback: a message to Drover with an optional category, email and files. */
export function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [email, setEmail] = useState("");
  const [files, setFiles] = useState<FeedbackAttachment[]>([]);
  const [pickFailed, setPickFailed] = useState(false);
  const [status, setStatus] = useState<Status>("editing");
  const sending = status === "sending";
  const sent = status === "sent" || status === "sent-without-files";
  const problem = attachmentProblem(files);
  const canSend = text.trim() !== "" && emailAccepted(email) && !problem && !sending;

  async function attach() {
    setPickFailed(false);
    try {
      const picked = await feedbackGateway.pickAttachments();
      if (picked) setFiles((current) => [...current, ...picked]);
    } catch {
      setPickFailed(true);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!canSend) return;
    setStatus("sending");
    try {
      const result = await feedbackGateway.send({
        text: text.trim(),
        category,
        email: email.trim(),
        attachmentIds: files.map((file) => file.id),
      });
      setStatus(result === "sent" || result === "sent-without-files" ? result : "failed");
    } catch {
      setStatus("failed");
    }
  }

  if (sent) {
    return (
      <ModalDialog title="Thanks for your feedback!" busy={false} onClose={onClose}>
        <div className="px-4 pb-4">
          <p role="status" className="mt-1 text-[12px] text-muted-foreground">
            {status === "sent" ? "Your message was sent." : "Feedback sent. Files couldn’t be attached."}
          </p>
          <div className="mt-4 flex justify-end">
            <button type="button" autoFocus onClick={onClose} className={primaryButton}>Done</button>
          </div>
        </div>
      </ModalDialog>
    );
  }

  return (
    <ModalDialog title="Send Feedback" busy={sending} onClose={onClose}>
      <form noValidate onSubmit={(event) => void submit(event)} className="space-y-3 px-4 pb-4 pt-3">
        <SegmentedControl
          ariaLabel="Category"
          size="sm"
          options={CATEGORIES}
          value={category}
          onChange={(value) => setCategory((current) => (current === value ? "" : value))}
          className="flex w-full [&>button]:flex-1 [&>button]:px-1"
        />

        <div className="space-y-1.5">
          <label htmlFor={`${id}-text`} className={fieldLabel}>Message</label>
          <textarea
            id={`${id}-text`}
            autoFocus
            required
            rows={4}
            maxLength={MAX_TEXT_LENGTH}
            value={text}
            disabled={sending}
            placeholder="What happened, or what would you like to change?"
            onChange={(event) => setText(event.target.value)}
            className={cn(textField, "resize-none py-2")}
          />
        </div>

        <EmailField value={email} onChange={setEmail} disabled={sending} />

        {files.length > 0 ? (
          <ul aria-label="Attached files" className="space-y-1">
            {files.map((file) => (
              <li key={file.id} className="flex items-center gap-2 rounded-lg bg-muted/40 py-1 pl-3 pr-1 text-[12px]">
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <span className={cn("shrink-0", unsendable(file) ? "text-destructive" : "text-muted-foreground")}>
                  {formatSize(file.size)}
                </span>
                <button
                  type="button"
                  disabled={sending}
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setFiles((current) => current.filter((other) => other.id !== file.id))}
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {problem || pickFailed ? (
          <p role="alert" className={fieldError}>{problem || "Couldn’t attach the files."}</p>
        ) : null}
        {status === "failed" ? (
          <p role="alert" className={fieldError}>Couldn’t send your feedback. Check your connection and try again.</p>
        ) : null}

        <div className="flex items-center gap-1 pt-1">
          <button
            type="button"
            disabled={sending}
            onClick={() => void attach()}
            title={`Up to ${MAX_ATTACHMENTS} files, 20 MB each`}
            className={cn(secondaryButton, "-ml-2.5 mr-auto px-2.5")}
          >
            <Paperclip className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Attach Files…
          </button>
          <button type="button" disabled={sending} onClick={onClose} className={secondaryButton}>Cancel</button>
          <button type="submit" disabled={!canSend} className={primaryButton}>
            {sending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {status === "failed" ? "Try Again" : "Send"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
