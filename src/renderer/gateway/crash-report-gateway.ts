import { ipc } from "@/gen/ipc";
import type { PendingCrashResponse, SendCrashRequest } from "@/gen/crash_reports";

/** Renderer-side wrapper over the crash report IPC client. */
export const crashReportGateway = {
  /** The crash of an earlier launch, or null when there is none to ask about. */
  async pending(): Promise<PendingCrashResponse | null> {
    const crash = await ipc.crashReport.Pending({});
    return crash.found ? crash : null;
  },

  /** Resolves to "sent", "sent-without-files", "refused" or "failed". */
  async send(request: SendCrashRequest): Promise<string> {
    return (await ipc.crashReport.Send(request)).result;
  },

  /** Deletes the pending crash, as the user chose not to send it. */
  decline(): Promise<unknown> {
    return ipc.crashReport.Decline({});
  },
};
