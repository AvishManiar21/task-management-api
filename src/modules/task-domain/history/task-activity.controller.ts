import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../user-domain/decorators/current-user.decorator';
import { Permissions } from '../../user-domain/decorators/permissions.decorator';
import { TaskActivityService } from './task-activity.service';
import { ActivityQueryDto } from './dto/activity-query.dto';

@ApiTags('Activity')
@ApiBearerAuth()
@Controller()
export class TaskActivityController {
  constructor(private readonly activity: TaskActivityService) {}

  @Get('tasks/:id/history')
  @Permissions('task:read')
  @ApiOperation({ summary: "A task's history: who changed what, when and why (newest first)" })
  @ApiParam({ name: 'id', description: 'Task ID' })
  @ApiResponse({ status: 404, description: 'Task not found, or not in one of your teams' })
  taskHistory(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any) {
    return this.activity.forTask(id, user);
  }

  @Get('workspaces/:id/activity')
  @Permissions('task:read')
  @ApiOperation({ summary: "A team's activity feed, newest first. Pass nextBefore as before for the next page" })
  @ApiParam({ name: 'id', description: 'Workspace ID' })
  @ApiResponse({ status: 404, description: 'Not one of your teams' })
  workspaceActivity(@Param('id', ParseUUIDPipe) id: string, @Query() query: ActivityQueryDto, @CurrentUser() user: any) {
    return this.activity.forWorkspace(id, user, query);
  }
}
