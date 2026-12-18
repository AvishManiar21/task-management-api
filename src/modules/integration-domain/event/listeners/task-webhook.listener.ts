import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { TaskEvent, TaskEventName } from '@modules/task-domain/task/task-events';
import { EventPublisherService } from '../services/event-publisher.service';
import { EventType } from '../../enums/event-type.enum';

/**
 * Publishes task domain events as integration events, which records them and
 * delivers them to matching webhook subscriptions.
 */
@Injectable()
export class TaskWebhookListener {
  private readonly logger = new LoggerService();

  constructor(private readonly eventPublisher: EventPublisherService) {
    this.logger.setContext('TaskWebhookListener');
  }

  @OnEvent(TaskEventName.CREATED, { async: true })
  onCreated(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_CREATED, event);
  }

  @OnEvent(TaskEventName.UPDATED, { async: true })
  onUpdated(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_UPDATED, event);
  }

  @OnEvent(TaskEventName.DELETED, { async: true })
  onDeleted(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_DELETED, event);
  }

  @OnEvent(TaskEventName.ASSIGNED, { async: true })
  onAssigned(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_ASSIGNED, event);
  }

  @OnEvent(TaskEventName.COMPLETED, { async: true })
  onCompleted(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_COMPLETED, event);
  }

  @OnEvent(TaskEventName.STATE_CHANGED, { async: true })
  onStateChanged(event: TaskEvent): Promise<void> {
    return this.publish(EventType.TASK_STATE_CHANGED, event);
  }

  private async publish(type: EventType, event: TaskEvent): Promise<void> {
    // Listener errors must never reach the emitter: an unhandled rejection stops the process
    try {
      const { actorId, ...payload } = event;
      await this.eventPublisher.publish(type, event.taskId, 'task', payload, actorId);
    } catch (error) {
      this.logger.error('Failed to publish task event', error.stack, { type, taskId: event.taskId });
    }
  }
}
