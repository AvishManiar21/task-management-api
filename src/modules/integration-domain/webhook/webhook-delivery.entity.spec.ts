import { WebhookDelivery } from './webhook-delivery.entity';
import { WebhookStatus } from '../enums/webhook-status.enum';

describe('WebhookDelivery retry schedule', () => {
  const minutes = (ms: number) => Math.round(ms / 60000);

  it('backs off 1, 5, 15 and 60 minutes, then gives up', () => {
    const delivery = new WebhookDelivery();
    delivery.attempts = 0;
    delivery.status = WebhookStatus.PENDING;

    const delays: number[] = [];
    for (let i = 0; i < 4; i++) {
      const before = Date.now();
      delivery.markAsFailed(500, 'boom');
      expect(delivery.status).toBe(WebhookStatus.RETRYING);
      delays.push(minutes(delivery.nextRetryAt!.getTime() - before));
    }
    expect(delays).toEqual([1, 5, 15, 60]);

    delivery.markAsFailed(500, 'boom');
    expect(delivery.attempts).toBe(5);
    expect(delivery.status).toBe(WebhookStatus.FAILED);
    expect(delivery.nextRetryAt).toBeNull();
  });
});
