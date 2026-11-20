export interface PasswordContext {
  username?: string | null;
  email?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

/** 0005: 12–72 bytes, must not contain the user's own identifiers. Returns an error message or null. */
export function passwordPolicyError(password: string, user: PasswordContext): string | null {
  const bytes = Buffer.byteLength(password);
  if (password.length < 12) return 'Password must be at least 12 characters';
  if (bytes > 72) return 'Password must be at most 72 bytes';

  const lower = password.toLowerCase();
  const identifiers = [user.username, user.email?.split('@')[0], user.firstName, user.lastName]
    .map((v) => v?.trim().toLowerCase())
    // Names under 3 letters would reject too many good passwords.
    .filter((v): v is string => !!v && v.length >= 3);
  if (identifiers.some((id) => lower.includes(id))) return 'Password must not contain your name, username or email';
  return null;
}
