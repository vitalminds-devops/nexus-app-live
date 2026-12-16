import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { VISION_PORT, type VisionPort } from '../ports/vision.port.js';
import type { Claim } from './verification.repository.js';
import { VerificationService } from './verification.service.js';

const POLL_MS = 2000;
/** Photos checked at once by one API instance (decision 0013 § 6). */
export const CONCURRENCY = 3;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 30 * 60_000;

/** The wait before a photo is tried again after `attempts` failed checks: 30 s, doubling, at most 30 min. */
export const retryDelay = (attempts: number) => Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS);

/**
 * Checks PENDING photos, up to three at a time per API instance, like ReportsWorker (decision 0013 § 6, § 14). Photos
 * are claimed in the database, so several instances never check the same photo; a restart needs no recovery step,
 * since anything still PENDING is claimed again once due. Each cycle first re-checks photos whose job order changed
 * (Q0013-5). With AI off it never polls, so photos stay PENDING.
 */
@Injectable()
export class VerificationProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VerificationProcessor.name);
  private timer?: NodeJS.Timeout;
  private ticking = false;
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(
    private readonly verification: VerificationService,
    @Inject(VISION_PORT) private readonly vision: VisionPort,
  ) {}

  onApplicationBootstrap() {
    if (this.vision.enabled()) this.timer = setInterval(() => void this.tick(), POLL_MS);
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  /** One cycle: re-check changed job orders, then start checks while fewer than CONCURRENCY run here. Public for tests. */
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.verification.recheckChangedJobOrders();
      if (this.inFlight.size >= CONCURRENCY) return;
      for (const claim of await this.verification.claim(CONCURRENCY - this.inFlight.size)) this.inFlight.set(claim.id, this.run(claim));
    } catch (e) {
      this.logger.error(e);
    } finally {
      this.ticking = false;
    }
  }

  /** Resolves when every check started so far has finished. For tests and shutdown. */
  async drain() {
    while (this.inFlight.size) await Promise.all(this.inFlight.values());
  }

  private async run({ id, checkAttempts }: Claim) {
    try {
      await this.verification.verify(id);
    } catch (e) {
      // The photo stays PENDING; it is due again later, waiting longer each time.
      const attempts = checkAttempts + 1;
      await this.verification.release(id, attempts, retryDelay(attempts)).catch((err: unknown) => this.logger.error(err));
      this.logger.warn(`Photo ${id} left pending (attempt ${attempts}): ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.inFlight.delete(id);
    }
  }
}
