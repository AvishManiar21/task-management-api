import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { WebhookService } from './webhook.service';

/**
 * Runs WebhookService.processRetries on a fixed interval so failed deliveries
 * are retried on their backoff schedule.
 *
 * WEBHOOK_RETRY_INTERVAL_MS sets the interval (default 60000); 0 disables it,
 * e.g. on extra replicas when only one instance should run retries.
 */
@Injectable()
export class WebhookRetryScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new LoggerService();
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly webhookService: WebhookService) {
    this.logger.setContext('WebhookRetryScheduler');
  }

  onApplicationBootstrap(): void {
    const interval = Number(process.env.WEBHOOK_RETRY_INTERVAL_MS ?? 60000);
    if (!Number.isFinite(interval) || interval <= 0) {
      this.logger.log('Webhook retries disabled');
      return;
    }
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    // Skip a tick rather than overlap a slow run
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.webhookService.processRetries();
    } catch (error) {
      this.logger.error('Webhook retry run failed', error.stack);
    } finally {
      this.running = false;
    }
  }
}
