import { passwordPolicyError } from './password-policy.js';

const user = { username: 'jdelacruz', email: 'juan.dc@example.test', firstName: 'Juan', lastName: 'Dela Cruz' };

describe('passwordPolicyError', () => {
  it('enforces 12 characters to 72 bytes', () => {
    expect(passwordPolicyError('Short-pass1', user)).toMatch(/12/);
    expect(passwordPolicyError('a'.repeat(73), user)).toMatch(/72/);
    // Multi-byte characters count as bytes for bcrypt's limit.
    expect(passwordPolicyError('é'.repeat(37), user)).toMatch(/72/);
    expect(passwordPolicyError('a-good-passphrase', user)).toBeNull();
  });

  it('rejects passwords containing the user’s own identifiers', () => {
    expect(passwordPolicyError('my-JDELACRUZ-pass', user)).not.toBeNull();
    expect(passwordPolicyError('juan.dc-forever!', user)).not.toBeNull();
    expect(passwordPolicyError('hello-juan-12345', user)).not.toBeNull();
  });
});
