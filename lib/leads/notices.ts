/** Shared by the app and the demo. */
export function duplicateEmailNotice(email: string): string {
  return `The contact was added without an email: ${email} already belongs to another contact, so this may be a duplicate.`;
}
