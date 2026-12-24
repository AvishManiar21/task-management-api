import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../decorators/current-user.decorator';
import { WorkspaceActor, WorkspaceService } from './workspace.service';
import { ChangeMemberRoleDto, CreateInviteDto, InviteTokenDto, WorkspaceNameDto } from './dto/workspace.dto';

/**
 * Workspaces ("teams" in the web client). Anyone signed in can create one and
 * becomes its owner; the role rules live in WorkspaceService.
 */
@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('workspaces')
export class WorkspaceController {
  constructor(private readonly workspaces: WorkspaceService) {}

  @Get()
  @ApiOperation({ summary: 'Workspaces you belong to, with your role in each' })
  list(@CurrentUser() user: WorkspaceActor) {
    return this.workspaces.listMine(user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a workspace; you become its owner' })
  @ApiResponse({ status: 201 })
  async create(@Body() dto: WorkspaceNameDto, @CurrentUser() user: WorkspaceActor) {
    const workspace = await this.workspaces.create(user, dto.name);
    return this.workspaces.get(workspace.id, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'A workspace and your role in it' })
  @ApiResponse({ status: 404, description: 'No such workspace, or you are not a member' })
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.get(id, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a workspace (admin or owner)' })
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() dto: WorkspaceNameDto, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.rename(id, user, dto.name);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a workspace and its tasks (owner)' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.remove(id, user);
  }

  @Get(':id/members')
  @ApiOperation({ summary: 'Members and their roles' })
  members(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.listMembers(id, user);
  }

  @Patch(':id/members/:userId')
  @ApiOperation({ summary: "Change a member's role" })
  @ApiResponse({ status: 409, description: 'The workspace would be left without an owner' })
  changeRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ChangeMemberRoleDto,
    @CurrentUser() user: WorkspaceActor,
  ) {
    return this.workspaces.changeRole(id, user, userId, dto.role);
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a member, or leave by removing yourself' })
  removeMember(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() user: WorkspaceActor,
  ) {
    return this.workspaces.removeMember(id, user, userId);
  }

  @Get(':id/invites')
  @ApiOperation({ summary: 'Pending invites (admin or owner)' })
  invites(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.listInvites(id, user);
  }

  @Post(':id/invites')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Invite an email address; the response holds the link token once' })
  invite(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateInviteDto, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.createInvite(id, user, dto.email, dto.role);
  }

  @Delete(':id/invites/:inviteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a pending invite' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
    @CurrentUser() user: WorkspaceActor,
  ) {
    return this.workspaces.revokeInvite(id, inviteId, user);
  }
}

/** Invites from the invitee's side. */
@ApiTags('Workspaces')
@ApiBearerAuth()
@Controller('invites')
export class InviteController {
  constructor(private readonly workspaces: WorkspaceService) {}

  @Get()
  @ApiOperation({ summary: 'Pending invites addressed to your email' })
  mine(@CurrentUser() user: WorkspaceActor) {
    return this.workspaces.myInvites(user);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'What an invite link is for' })
  preview(@Body() dto: InviteTokenDto, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.previewByToken(dto.token, user);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @ApiOperation({ summary: 'Accept an invite link' })
  acceptLink(@Body() dto: InviteTokenDto, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.acceptByToken(dto.token, user);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept an invite addressed to you' })
  accept(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.acceptById(id, user);
  }

  @Post(':id/decline')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Decline an invite addressed to you' })
  decline(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: WorkspaceActor) {
    return this.workspaces.declineById(id, user);
  }
}
