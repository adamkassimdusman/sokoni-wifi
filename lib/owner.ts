export const OWNER_EMAIL = "adamkassimdusman@gmail.com";
export function ownerEmail() {
  return (process.env.ADMIN_BOOTSTRAP_EMAIL || OWNER_EMAIL)
    .trim()
    .toLowerCase();
}
export function allowedOwner(email: string) {
  return email.trim().toLowerCase() === ownerEmail();
}
export function validatePassword(password: string) {
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72)
    throw new Error(
      "Use at least 12 characters and no more than 72 UTF-8 bytes.",
    );
}
