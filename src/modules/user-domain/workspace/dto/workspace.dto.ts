import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsString, Length, MaxLength } from 'class-validator';
import { WorkspaceRole } from '../workspace-role.enum';

export class WorkspaceNameDto {
  @ApiProperty({ example: 'Design studio', minLength: 1, maxLength: 80 })
  @IsString()
  @Length(1, 80)
  name: string;
}

export class CreateInviteDto {
  @ApiProperty({ example: 'sam@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ enum: WorkspaceRole, example: WorkspaceRole.MEMBER })
  @IsEnum(WorkspaceRole)
  role: WorkspaceRole;
}

export class ChangeMemberRoleDto {
  @ApiProperty({ enum: WorkspaceRole })
  @IsEnum(WorkspaceRole)
  role: WorkspaceRole;
}

export class InviteTokenDto {
  @ApiProperty({ description: 'The token from the invite link' })
  @IsString()
  @Length(20, 200)
  token: string;
}
