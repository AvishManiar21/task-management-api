import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { LoggerService } from '@common/infrastructure/logging/logger.service';
import { TaskEvent, TaskEventName } from '@modules/task-domain/task/task-events';
import { NotificationService } from '../services/notification.service';
import { PreferenceService } from '../../preference/services/preference.service';
import { NotificationType } from '../../enums/notification-type.enum';
import { NotificationChannel } from '../../enums/notification-channel.enum';

/**
 * Turns task domain events into in-app notifications.
 *
 * - task.assigned       -> the assignee
 * - task.state_changed  -> creator and assignee
 * - task.completed      -> creator and assignee
 *
 * The user who caused the change is never notified, and each recipient's
 * preferences (in-app enabled, enabled event types) are respected.
 */
@Injectable()
export class TaskNotificationListener {
  private readonly logger = new LoggerService();

  constructor(
    private readonly notificationService: NotificationService,
    private readonly preferenceService: PreferenceService,
  ) {
    this.logger.setContext('TaskNotificationListener');
  }

  @OnEvent(TaskEventName.ASSIGNED, { async: true })
  async onAssigned(event: TaskEvent): Promise<void> {
    await this.notify(event, [event.assigneeId], NotificationType.TASK_ASSIGNED, `You were assigned "${event.title}"`);
  }

  @OnEvent(TaskEventName.STATE_CHANGED, { async: true })
  async onStateChanged(event: TaskEvent): Promise<void> {
    const state = event.details?.toStateName ?? 'a new state';
    await this.notify(
      event,
      [event.creatorId, event.assigneeId],
      NotificationType.TASK_STATE_CHANGED,
      `"${event.title}" moved to ${state}`,
    );
  }

  @OnEvent(TaskEventName.COMPLETED, { async: true })
  async onCompleted(event: TaskEvent): Promise<void> {
    await this.notify(
      event,
      [event.creatorId, event.assigneeId],
      NotificationType.TASK_COMPLETED,
      `"${event.title}" was completed`,
    );
  }

  private async notify(
    event: TaskEvent,
    candidates: Array<string | null>,
    type: NotificationType,
    title: string,
  ): Promise<void> {
    // Listener errors must never reach the emitter: an unhandled rejection stops the process
    try {
      const recipients = [...new Set(candidates.filter((id): id is string => !!id && id !== event.actorId))];
      for (const userId of recipients) {
        const preferences = await this.preferenceService.getPreferences(userId);
        if (!preferences.inAppEnabled || !preferences.enabledEventTypes?.includes(type)) {
          continue;
        }
        await this.notificationService.send({
          userId,
          type,
          title,
          message: '',
          channel: NotificationChannel.IN_APP,
          metadata: { taskId: event.taskId, actorId: event.actorId },
        });
      }
    } catch (error) {
      this.logger.error('Failed to create task notification', error.stack, { taskId: event.taskId, type });
    }
  }
}
