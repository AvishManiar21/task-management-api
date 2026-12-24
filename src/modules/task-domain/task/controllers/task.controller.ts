import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  ParseIntPipe,
  ParseUUIDPipe,
  ParseBoolPipe,
  ParseEnumPipe,
  DefaultValuePipe,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { TaskService } from '../services/task.service';
import { CreateTaskDto } from '../dto/create-task.dto';
import { UpdateTaskDto } from '../dto/update-task.dto';
import { TransitionTaskDto } from '../dto/transition-task.dto';
import { TaskResponseDto, TaskListResponseDto } from '../dto/task-response.dto';
import { plainToInstance } from 'class-transformer';
import { CurrentUser } from '../../../user-domain/decorators/current-user.decorator';
import { Priority } from '../../enums/priority.enum';
import { Permissions } from '../../../user-domain/decorators/permissions.decorator';

const optionalUuid = new ParseUUIDPipe({ optional: true });

/**
 * Task Controller
 *
 * Endpoints for task management including:
 * - CRUD operations
 * - Workflow state transitions
 * - Filtering and searching
 * - Template instantiation
 *
 * @tag Tasks
 */
@ApiTags('Tasks')
@Controller('tasks')
@ApiBearerAuth()
export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  /**
   * Create a new task
   */
  @Post()
  @Permissions('task:create')
  @ApiOperation({ summary: 'Create a new task' })
  @ApiResponse({
    status: 201,
    description: 'Task created successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid task data' })
  async create(
    @Body() createTaskDto: CreateTaskDto,
    @CurrentUser() user: any,
  ): Promise<TaskResponseDto> {
    const task = await this.taskService.create(createTaskDto, user);

    const response = plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });

    // Add computed fields
    response.isOverdue = task.isOverdue();
    response.isCompleted = task.isCompleted();

    return response;
  }

  /**
   * Get all tasks with filters
   */
  @Get()
  @Permissions('task:read')
  @ApiOperation({ summary: 'Get all tasks with optional filters' })
  @ApiQuery({ name: 'workspaceId', required: false, description: 'Only tasks in this workspace (default: all of yours)' })
  @ApiQuery({ name: 'assigneeId', required: false, description: 'Filter by assignee ID' })
  @ApiQuery({ name: 'creatorId', required: false, description: 'Filter by creator ID' })
  @ApiQuery({ name: 'workflowId', required: false, description: 'Filter by workflow ID' })
  @ApiQuery({ name: 'currentStateId', required: false, description: 'Filter by workflow state ID' })
  @ApiQuery({ name: 'priority', required: false, enum: Priority, description: 'Filter by priority' })
  @ApiQuery({ name: 'isCompleted', required: false, type: Boolean, description: 'Filter by completion status' })
  @ApiQuery({ name: 'parentTaskId', required: false, description: 'Filter by parent task ID (use "null" for root tasks)' })
  @ApiQuery({ name: 'page', required: false, type: Number, description: 'Page number (default: 1)' })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, description: 'Page size (default: 20, max: 100)' })
  @ApiResponse({
    status: 200,
    description: 'Tasks retrieved successfully',
    type: TaskListResponseDto,
  })
  async findAll(
    @CurrentUser() user: any,
    @Query('workspaceId', optionalUuid) workspaceId?: string,
    @Query('assigneeId', optionalUuid) assigneeId?: string,
    @Query('creatorId', optionalUuid) creatorId?: string,
    @Query('workflowId', optionalUuid) workflowId?: string,
    @Query('currentStateId', optionalUuid) currentStateId?: string,
    @Query('priority', new ParseEnumPipe(Priority, { optional: true })) priority?: Priority,
    @Query('isCompleted', new ParseBoolPipe({ optional: true })) isCompleted?: boolean,
    @Query('parentTaskId') parentTaskId?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number = 1,
    @Query('pageSize', new DefaultValuePipe(20), ParseIntPipe) pageSize: number = 20,
  ): Promise<TaskListResponseDto> {
    if (page < 1) {
      throw new BadRequestException('page must be 1 or greater');
    }
    if (pageSize < 1 || pageSize > 100) {
      throw new BadRequestException('pageSize must be between 1 and 100');
    }
    if (parentTaskId !== undefined && parentTaskId !== 'null') {
      await optionalUuid.transform(parentTaskId, { type: 'query', data: 'parentTaskId' });
    }
    const filters = {
      workspaceId,
      assigneeId,
      creatorId,
      workflowId,
      currentStateId,
      priority,
      isCompleted,
      parentTaskId,
    };

    const { tasks, total } = await this.taskService.findAll(filters, page, pageSize, user);

    const taskDtos = tasks.map((task) => {
      const dto = plainToInstance(TaskResponseDto, task, {
        excludeExtraneousValues: true,
      });
      dto.isOverdue = task.isOverdue();
      dto.isCompleted = task.isCompleted();
      return dto;
    });

    return {
      tasks: taskDtos,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  /**
   * Get task by ID
   */
  @Get(':id')
  @Permissions('task:read')
  @ApiOperation({ summary: 'Get task by ID' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task retrieved successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any): Promise<TaskResponseDto> {
    const task = await this.taskService.findOneForActor(id, user, [
      'workflow',
      'currentState',
      'template',
    ]);

    const response = plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });

    response.isOverdue = task.isOverdue();
    response.isCompleted = task.isCompleted();

    return response;
  }

  /**
   * Update task
   */
  @Put(':id')
  @Permissions('task:update')
  @ApiOperation({ summary: 'Update a task' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task updated successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @ApiResponse({ status: 409, description: 'Version conflict (task was modified)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateTaskDto: UpdateTaskDto,
    @CurrentUser() user: any,
  ): Promise<TaskResponseDto> {
    const task = await this.taskService.update(id, updateTaskDto, user);

    const response = plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });

    response.isOverdue = task.isOverdue();
    response.isCompleted = task.isCompleted();

    return response;
  }

  /**
   * Transition task to new workflow state
   */
  @Patch(':id/transition')
  @Permissions('task:transition')
  @ApiOperation({ summary: 'Transition task to a new workflow state' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({
    status: 200,
    description: 'Task transitioned successfully',
    type: TaskResponseDto,
  })
  @ApiResponse({ status: 404, description: 'Task not found' })
  @ApiResponse({ status: 400, description: 'Invalid transition' })
  @ApiResponse({ status: 409, description: 'Version conflict (task was modified)' })
  async transition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() transitionDto: TransitionTaskDto,
    @CurrentUser() user: any,
  ): Promise<TaskResponseDto> {
    const task = await this.taskService.transition(id, transitionDto, user);

    const response = plainToInstance(TaskResponseDto, task, {
      excludeExtraneousValues: true,
    });

    response.isOverdue = task.isOverdue();
    response.isCompleted = task.isCompleted();

    return response;
  }

  /**
   * Delete task (soft delete)
   */
  @Delete(':id')
  @Permissions('task:update') // plus the creator-or-admin rule in TaskService
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a task (soft delete)' })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 204, description: 'Task deleted successfully' })
  @ApiResponse({ status: 404, description: 'Task not found' })
  async remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any): Promise<void> {
    await this.taskService.remove(id, user);
  }
}
