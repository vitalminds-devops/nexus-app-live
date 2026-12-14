/** Domain errors: services throw these, and the VeriFi exception filter maps them to HTTP. */
/** 404 */
export class VerifiNotFound extends Error {}
/** 409 */
export class VerifiConflict extends Error {}
/** 400 */
export class VerifiInvalid extends Error {}
/** 422: the request was well formed but its content can't be accepted (a photo changed after capture). */
export class VerifiUnprocessable extends Error {}
/** 410: the thing existed but was removed for good (a photo purged after the retention period). */
export class VerifiGone extends Error {}
/** 503: a Nexus dependency failed. Never used for "not found". */
export class VerifiUnavailable extends Error {}
