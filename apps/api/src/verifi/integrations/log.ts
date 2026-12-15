import { Logger } from '@nestjs/common';

const logger = new Logger('VerifiVision');

/** The old app's pino-style `log.info(fields, message)` (Appendix A12), on Nest's logger. */
export const log = {
  info: (fields: object, message: string) => logger.log(`${message} ${JSON.stringify(fields)}`),
  warn: (fields: object, message: string) => logger.warn(`${message} ${JSON.stringify(fields)}`),
};
