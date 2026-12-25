import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserDomainModule } from '../user-domain/user-domain.module';

// Entities
import { Task } from './task/task.entity';
import { Workflow } from './workflow/workflow.entity';
import { WorkflowState } from './workflow/workflow-state.entity';
import { WorkflowTransition } from './workflow/workflow-transition.entity';
import { TaskTemplate } from './template/task-template.entity';
import { TaskDependency } from './dependency/task-dependency.entity';
import { Comment } from './comment/comment.entity';
import { Attachment } from './attachment/attachment.entity';
import { TaskHistory } from './history/task-history.entity';
import { User } from '../user-domain/user/user.entity';
import { TaskActivityService } from './history/task-activity.service';
import { TaskActivityController } from './history/task-activity.controller';

// Services
import { TaskService } from './task/services/task.service';
import { WorkflowService } from './workflow/services/workflow.service';

// Controllers
import { TaskController } from './task/controllers/task.controller';
import { WorkflowController } from './workflow/controllers/workflow.controller';

/**
 * Task Domain Module
 *
 * Encapsulates all task management functionality including:
 * - Task CRUD operations
 * - Workflow management
 * - Task templates
 * - Comments and attachments
 * - Task dependencies
 * - Audit history
 *
 * Entities: 9 total
 * - Task (core entity)
 * - Workflow, WorkflowState, WorkflowTransition
 * - TaskTemplate
 * - TaskDependency
 * - Comment
 * - Attachment
 * - TaskHistory
 */
@Module({
  imports: [
    UserDomainModule, // AuthorizationService and UserService for the task access rule
    TypeOrmModule.forFeature([
      // Core entities
      Task,
      Workflow,
      WorkflowState,
      WorkflowTransition,
      TaskTemplate,
      TaskDependency,
      Comment,
      Attachment,
      TaskHistory,
      User, // names in the activity timeline
    ]),
  ],
  controllers: [
    TaskController,
    WorkflowController,
    TaskActivityController,
  ],
  providers: [
    TaskService,
    WorkflowService,
    TaskActivityService,
  ],
  exports: [
    TaskService,
    WorkflowService,
  ],
})
export class TaskDomainModule {}
