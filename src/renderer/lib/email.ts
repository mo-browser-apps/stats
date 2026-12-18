/**
 * The addresses Drover takes. The same check as main's crash reports and
 * feedback: Drover refuses a whole message with an address it rejects.
 */
const EMAIL =
  /^(?!\.)(?!.*\.\.)(?=.{1,254}$)[A-Za-z0-9_'+\-.]*[A-Za-z0-9_+-]@([A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/;

/** Whether the optional email field can be sent as is: empty, or an address Drover takes. */
export function emailAccepted(email: string): boolean {
  const trimmed = email.trim();
  return trimmed === "" || EMAIL.test(trimmed);
}
