import { BadRequestException, NotFoundException } from '@nestjs/common';
import { WebhookService } from './webhook.service';

describe('WebhookService ownership and URL checks', () => {
  let subscriptionRepo: Record<string, jest.Mock>;
  let deliveryRepo: Record<string, jest.Mock>;
  let service: WebhookService;

  const aliceSubscription = { id: 'sub-1', createdBy: 'alice', url: 'https://hooks.example.com/a', events: [] };

  beforeEach(() => {
    subscriptionRepo = {
      findOne: jest.fn().mockResolvedValue(aliceSubscription),
      save: jest.fn().mockImplementation((s) => Promise.resolve(s)),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    deliveryRepo = {
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn(),
    };
    service = new WebhookService(subscriptionRepo as any, deliveryRepo as any);
  });

  it.each([
    ['getSubscription', (s: WebhookService) => s.getSubscription('sub-1', 'bob')],
    ['updateSubscription', (s: WebhookService) => s.updateSubscription('sub-1', { url: 'https://evil.example.com' } as any, 'bob')],
    ['deleteSubscription', (s: WebhookService) => s.deleteSubscription('sub-1', 'bob')],
    ['regenerateSecret', (s: WebhookService) => s.regenerateSecret('sub-1', 'bob')],
    ['getDeliveryHistory', (s: WebhookService) => s.getDeliveryHistory('sub-1', 'bob')],
  ])("%s reports someone else's subscription as not found", async (_name, call) => {
    await expect(call(service)).rejects.toThrow(NotFoundException);
    expect(subscriptionRepo.save).not.toHaveBeenCalled();
    expect(subscriptionRepo.remove).not.toHaveBeenCalled();
    expect(deliveryRepo.find).not.toHaveBeenCalled();
  });

  it("hides someone else's delivery", async () => {
    deliveryRepo.findOne.mockResolvedValue({ id: 'd-1', subscription: aliceSubscription });
    await expect(service.getDelivery('d-1', 'bob')).rejects.toThrow(NotFoundException);
    await expect(service.getDelivery('d-1', 'alice')).resolves.toMatchObject({ id: 'd-1' });
  });

  it('refuses to point a subscription at an internal address', async () => {
    await expect(
      service.updateSubscription('sub-1', { url: 'https://169.254.169.254/latest/meta-data/' } as any, 'alice'),
    ).rejects.toThrow(BadRequestException);
    expect(subscriptionRepo.save).not.toHaveBeenCalled();
  });

  it('matches event types against the comma-separated events column', async () => {
    const qb = { where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(), getMany: jest.fn().mockResolvedValue([]) };
    subscriptionRepo.createQueryBuilder = jest.fn().mockReturnValue(qb);

    await service.listActiveSubscriptionsForEvent('task.created' as any);

    expect(qb.andWhere).toHaveBeenCalledWith(":eventType = ANY(string_to_array(subscription.events, ','))", {
      eventType: 'task.created',
    });
  });

  it('rejects unknown event types on update', async () => {
    await expect(
      service.updateSubscription('sub-1', { events: ['task.exploded'] } as any, 'alice'),
    ).rejects.toThrow('Invalid event types: task.exploded');
  });
});
