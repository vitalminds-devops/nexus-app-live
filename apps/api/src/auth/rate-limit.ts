// Test-only knob (AUTH_RATE_LIMIT_MULTIPLIER) so browser tests don't trip the login limits. Module-level because
// @Throttle decorators are evaluated at import time; the limit is resolved per request.
let multiplier = 1;

export const setAuthRateLimitMultiplier = (n: number) => {
  multiplier = n;
};

export const authLimit = (base: number) => () => base * multiplier;
