import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { VISION_PORT, type VisionPort } from '../ports/vision.port.js';
import { VerificationService } from './verification.service.js';

const POLL_MS = 2000;
/** Photos checked at once (decision 0013 § 6). */
export const CONCURRENCY = 3;
const FIRST_RETRY_MS = 30_000;
const MAX_RETRY_MS = 30 * 60_000;

/**
 * Polls for PENDING photos and checks up to three at a time, like ReportsWorker (decision 0013 § 6). A restart needs
 * no recovery step: anything left PENDING is picked up again. With AI off it never polls, so photos stay PENDING.
 */
// shortcut: in-flight photos and retry backoff live in this process; two API instances could check the same photo twice
// (two runs, double AI cost). Claim photos in the database (like report_jobs) before running more than one instance.
@Injectable()
export class VerificationProcessor implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VerificationProcessor.name);
  private timer?: NodeJS.Timeout;
  private ticking = false;
  private readonly inFlight = new Map<string, Promise<void>>();
  private readonly retries = new Map<string, { attempts: number; notBefore: number }>();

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

  /** Starts checks for pending photos while fewer than CONCURRENCY run. Public for tests. */
  async tick() {
    if (this.ticking || this.inFlight.size >= CONCURRENCY) return;
    this.ticking = true;
    try {
      const now = Date.now();
      const waiting = [...this.retries].filter(([, r]) => r.notBefore > now).map(([id]) => id);
      const ids = await this.verification.pending([...this.inFlight.keys(), ...waiting], CONCURRENCY - this.inFlight.size);
      for (const id of ids) this.inFlight.set(id, this.run(id));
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

  private async run(id: string) {
    try {
      await this.verification.verify(id);
      this.retries.delete(id);
    } catch (e) {
      // The photo stays PENDING; try again later, waiting longer each time.
      const attempts = (this.retries.get(id)?.attempts ?? 0) + 1;
      this.retries.set(id, { attempts, notBefore: Date.now() + Math.min(FIRST_RETRY_MS * 2 ** (attempts - 1), MAX_RETRY_MS) });
      this.logger.warn(`Photo ${id} left pending (attempt ${attempts}): ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.inFlight.delete(id);
    }
  }
}
