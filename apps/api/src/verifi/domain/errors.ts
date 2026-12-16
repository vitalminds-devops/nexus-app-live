/** Domain errors: services throw these, and the VeriFi exception filter maps them to HTTP (404, 409, 400/422). */
export class VerifiNotFound extends Error {}
export class VerifiConflict extends Error {}
export class VerifiInvalid extends Error {}
/** A Nexus dependency failed. Never used for "not found". */
export class VerifiUnavailable extends Error {}
