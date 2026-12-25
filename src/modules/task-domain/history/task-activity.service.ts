import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { TaskHistory } from './task-history.entity';
import { ChangeType } from '../enums/change-type.enum';
import { WorkflowState } from '../workflow/workflow-state.entity';
import { User } from '../../user-domain/user/user.entity';
import { TaskService } from '../task/services/task.service';
import { TaskActor } from '../task/task-events';
import { WorkspaceService } from '../../user-domain/workspace/workspace.service';
import { WorkspaceRole } from '../../user-domain/workspace/workspace-role.enum';

export type ActivityType = 'created' | 'updated' | 'moved' | 'deleted';

export interface ActivityEntry {
  id: string;
  type: ActivityType;
  /** The field that changed, for `updated` */
  field: string | null;
  /** Readable old and new values: state names for moves, people's names for the assignee */
  from: string | number | null;
  to: string | number | null;
  /** The reason given with the change, when there was one */
  comment: string | null;
  actor: { id: string; name: string | null };
  at: Date;
  task: { id: string; title: string; deleted: boolean };
}

/** Long or structured fields: the timeline says they changed, not what to */
const VALUE_HIDDEN_FIELDS = new Set(['description', 'recurrencePattern', 'customFields', 'tags']);

const TYPE_OF: Record<ChangeType, ActivityType> = {
  [ChangeType.CREATE]: 'created',
  [ChangeType.UPDATE]: 'updated',
  [ChangeType.TRANSITION]: 'moved',
  [ChangeType.DELETE]: 'deleted',
};

interface HistoryRow {
  id: string;
  task_id: string;
  change_type: ChangeType;
  field_name: string | null;
  old_value: { value?: unknown } | null;
  new_value: { value?: unknown } | null;
  changed_by: string;
  changed_at: Date;
  metadata: { comment?: string } | null;
  title: string;
  deleted_at: Date | null;
}

/**
 * Reads the audit trail back as a timeline: what changed, who changed it,
 * and why, for one task or for a whole team.
 */
@Injectable()
export class TaskActivityService {
  constructor(
    @InjectRepository(TaskHistory) private readonly historyRepo: Repository<TaskHistory>,
    @InjectRepository(WorkflowState) private readonly stateRepo: Repository<WorkflowState>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly taskService: TaskService,
    private readonly workspaceService: WorkspaceService,
  ) {}

  /** A task's history, newest first. Same access as reading the task. */
  async forTask(taskId: string, actor: TaskActor): Promise<ActivityEntry[]> {
    await this.taskService.findOneForActor(taskId, actor);
    const rows: HistoryRow[] = await this.historyRepo.query(
      `SELECT h."id", h."task_id", h."change_type", h."field_name", h."old_value", h."new_value",
              h."changed_by", h."changed_at", h."metadata", t."title", t."deleted_at"
         FROM "task_history" h JOIN "task" t ON t."id" = h."task_id"
        WHERE h."task_id" = $1
        ORDER BY h."changed_at" DESC, h."id" DESC
        LIMIT 500`,
      [taskId],
    );
    return this.render(rows);
  }

  /** Everything that happened in a team, newest first, a page at a time. */
  async forWorkspace(
    workspaceId: string,
    actor: TaskActor,
    options: { before?: string; since?: string; limit?: number } = {},
  ): Promise<{ entries: ActivityEntry[]; nextBefore: string | null }> {
    await this.workspaceService.requireRole(workspaceId, actor, WorkspaceRole.VIEWER);
    const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
    const rows: HistoryRow[] = await this.historyRepo.query(
      `SELECT h."id", h."task_id", h."change_type", h."field_name", h."old_value", h."new_value",
              h."changed_by", h."changed_at", h."metadata", t."title", t."deleted_at"
         FROM "task_history" h JOIN "task" t ON t."id" = h."task_id"
        WHERE t."workspace_id" = $1
          AND ($2::timestamptz IS NULL OR h."changed_at" < $2::timestamptz)
          AND ($3::timestamptz IS NULL OR h."changed_at" >= $3::timestamptz)
        ORDER BY h."changed_at" DESC, h."id" DESC
        LIMIT $4`,
      [workspaceId, options.before ?? null, options.since ?? null, limit + 1],
    );
    const page = rows.slice(0, limit);
    const nextBefore = rows.length > limit ? new Date(page[page.length - 1].changed_at).toISOString() : null;
    return { entries: await this.render(page), nextBefore };
  }

  private async render(rows: HistoryRow[]): Promise<ActivityEntry[]> {
    const raw = (v: { value?: unknown } | null) => (v && 'value' in v ? v.value : null);

    const userIds = new Set<string>();
    const stateIds = new Set<string>();
    for (const r of rows) {
      userIds.add(r.changed_by);
      if (r.change_type === ChangeType.TRANSITION) {
        [raw(r.old_value), raw(r.new_value)].forEach((v) => typeof v === 'string' && stateIds.add(v));
      }
      if (r.field_name === 'assigneeId') {
        [raw(r.old_value), raw(r.new_value)].forEach((v) => typeof v === 'string' && userIds.add(v));
      }
    }
    const [users, states] = await Promise.all([
      userIds.size
        ? this.userRepo.find({ where: { id: In([...userIds]) }, withDeleted: true, select: { id: true, name: true, displayName: true } })
        : [],
      stateIds.size ? this.stateRepo.find({ where: { id: In([...stateIds]) }, select: { id: true, name: true } }) : [],
    ]);
    const userName = new Map(users.map((u) => [u.id, u.displayName || u.name || null]));
    const stateName = new Map(states.map((s) => [s.id, s.name]));

    const readable = (r: HistoryRow, v: unknown): string | number | null => {
      if (v === null || v === undefined) return null;
      if (r.change_type === ChangeType.TRANSITION) return stateName.get(String(v)) ?? null;
      if (r.field_name === 'assigneeId') return userName.get(String(v)) ?? null;
      if (typeof v === 'number' || typeof v === 'string') return v;
      return null;
    };

    return rows.map((r) => {
      const type = TYPE_OF[r.change_type];
      const showValues = type === 'moved' || (type === 'updated' && !VALUE_HIDDEN_FIELDS.has(r.field_name ?? ''));
      return {
        id: r.id,
        type,
        field: type === 'updated' ? r.field_name : null,
        from: showValues ? readable(r, raw(r.old_value)) : null,
        to: showValues ? readable(r, raw(r.new_value)) : null,
        comment: r.metadata?.comment?.trim() || null,
        actor: { id: r.changed_by, name: userName.get(r.changed_by) ?? null },
        at: r.changed_at,
        task: { id: r.task_id, title: r.title, deleted: !!r.deleted_at },
      };
    });
  }
}
