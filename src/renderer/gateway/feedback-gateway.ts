import { ipc } from "@/gen/ipc";
import type { FeedbackAttachment, SendFeedbackRequest } from "@/gen/feedback";

/**
 * Renderer-side wrapper over the feedback IPC client. Main sends the message
 * to Drover; picked files stay in main and are referred to by id.
 */
export const feedbackGateway = {
  /** A native file picker; null when the user cancels. */
  async pickAttachments(): Promise<FeedbackAttachment[] | null> {
    const picked = await ipc.feedback.PickAttachments({});
    return picked.canceled ? null : picked.files;
  },

  /** Resolves to "sent", "sent-without-files" or "failed". */
  async send(request: SendFeedbackRequest): Promise<string> {
    return (await ipc.feedback.Send(request)).result;
  },

  /** Calls `onOpen` when main asks to open the form (Help > Send Feedback). Returns the unsubscribe. */
  onOpen(onOpen: () => void): () => void {
    const subscription = ipc.feedback.OnOpen({}).subscribe({ next: onOpen });
    return () => subscription.unsubscribe();
  },
};
