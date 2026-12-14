import { Catch, HttpStatus, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { VerifiConflict, VerifiGone, VerifiInvalid, VerifiNotFound, VerifiUnavailable, VerifiUnprocessable } from '../domain/errors.js';

const STATUS = new Map<unknown, HttpStatus>([
  [VerifiNotFound, HttpStatus.NOT_FOUND],
  [VerifiConflict, HttpStatus.CONFLICT],
  [VerifiInvalid, HttpStatus.BAD_REQUEST],
  [VerifiUnprocessable, HttpStatus.UNPROCESSABLE_ENTITY],
  [VerifiGone, HttpStatus.GONE],
  [VerifiUnavailable, HttpStatus.SERVICE_UNAVAILABLE],
]);

/** Maps VeriFi domain errors to HTTP with their message, like Nest's own error bodies. */
@Catch(VerifiNotFound, VerifiConflict, VerifiInvalid, VerifiUnprocessable, VerifiGone, VerifiUnavailable)
export class VerifiExceptionFilter implements ExceptionFilter {
  catch(error: Error, host: ArgumentsHost) {
    const statusCode = STATUS.get(error.constructor)!;
    host.switchToHttp().getResponse<Response>().status(statusCode).json({ statusCode, message: error.message });
  }
}
