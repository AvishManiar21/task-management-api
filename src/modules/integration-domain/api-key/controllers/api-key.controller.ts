import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  HttpCode,
  HttpStatus,
  UseGuards,
  ParseUUIDPipe,
  ParseIntPipe,
  ForbiddenException,
  BadRequestException,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
} from '@nestjs/swagger';
import { ApiKeyService } from '../services/api-key.service';
import {
  CreateApiKeyDto,
  UpdateApiKeyDto,
  ApiKeyResponseDto,
  ApiKeyCreatedResponseDto,
} from '../dto';
import { plainToInstance } from 'class-transformer';
import { Permissions } from '@modules/user-domain/decorators/permissions.decorator';
import { CurrentUser } from '../../../user-domain/decorators/current-user.decorator';

/**
 * API Key Controller
 *
 * Endpoints for API key management:
 * - Create API keys for external integrations
 * - List and manage API keys
 * - Revoke keys
 * - Track key usage
 *
 * Security:
 * - All endpoints require authentication (JWT Bearer token)
 * - Users can only manage their own API keys
 * - Plain text keys only shown once at creation
 * - Keys are stored as hashed values (bcrypt)
 *
 * API Key Format:
 * - Production: tmsk_live_<random-64-chars>
 * - Testing: tmsk_test_<random-64-chars>
 *
 * @tag API Keys
 */
@ApiTags('API Keys')
@Permissions('api_key:manage')
@Controller('api-keys')
@ApiBearerAuth()
export class ApiKeyController {
  constructor(private readonly apiKeyService: ApiKeyService) {}

  /**
   * Create a new API key
   */
  @Post()
  @ApiOperation({ summary: 'Create a new API key' })
  @ApiResponse({
    status: 201,
    description: 'API key created successfully',
    type: ApiKeyCreatedResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid API key data' })
  async createApiKey(
    @Body() createDto: CreateApiKeyDto,
    @CurrentUser() user: any,
    @Req() request: any,
  ): Promise<ApiKeyCreatedResponseDto> {
    ApiKeyController.rejectApiKeyCaller(request);
    const { plainKey, apiKey } = await this.apiKeyService.createApiKey(createDto, user.id);

    // Return response with plain key (only time it's shown)
    const response = plainToInstance(ApiKeyCreatedResponseDto, apiKey, {
      excludeExtraneousValues: true,
    }) as ApiKeyCreatedResponseDto;
    response.key = plainKey; // Add plain key to response

    return response;
  }

  /**
   * List all API keys for current user
   */
  @Get()
  @ApiOperation({ summary: 'List all API keys' })
  @ApiResponse({
    status: 200,
    description: 'API keys retrieved successfully',
    type: [ApiKeyResponseDto],
  })
  async listApiKeys(@CurrentUser() user: any): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.apiKeyService.listApiKeys(user.id);

    return apiKeys.map((key) =>
      plainToInstance(ApiKeyResponseDto, key, {
        excludeExtraneousValues: true,
      }),
    );
  }

  /**
   * Get a specific API key
   */
  @Get(':id')
  @ApiOperation({ summary: 'Get an API key by ID' })
  @ApiParam({ name: 'id', description: 'API key ID' })
  @ApiResponse({
    status: 200,
    description: 'API key retrieved successfully',
    type: ApiKeyResponseDto,
  })
  @ApiResponse({ status: 404, description: 'API key not found' })
  async getApiKey(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: any,
  ): Promise<ApiKeyResponseDto> {
    const apiKey = await this.apiKeyService.getApiKey(id, user.id);

    return plainToInstance(ApiKeyResponseDto, apiKey, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Update an API key
   */
  @Put(':id')
  @ApiOperation({ summary: 'Update an API key' })
  @ApiParam({ name: 'id', description: 'API key ID' })
  @ApiResponse({
    status: 200,
    description: 'API key updated successfully',
    type: ApiKeyResponseDto,
  })
  @ApiResponse({ status: 404, description: 'API key not found' })
  async updateApiKey(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() updateDto: UpdateApiKeyDto,
    @CurrentUser() user: any,
    @Req() request: any,
  ): Promise<ApiKeyResponseDto> {
    ApiKeyController.rejectApiKeyCaller(request);
    const apiKey = await this.apiKeyService.updateApiKey(id, updateDto, user.id);

    return plainToInstance(ApiKeyResponseDto, apiKey, {
      excludeExtraneousValues: true,
    });
  }

  /**
   * Revoke an API key
   */
  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke an API key' })
  @ApiParam({ name: 'id', description: 'API key ID' })
  @ApiResponse({
    status: 200,
    description: 'API key revoked successfully',
  })
  @ApiResponse({ status: 404, description: 'API key not found' })
  async revokeApiKey(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any): Promise<void> {
    await this.apiKeyService.revokeApiKey(id, user.id);
  }

  /**
   * Delete an API key
   */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an API key' })
  @ApiParam({ name: 'id', description: 'API key ID' })
  @ApiResponse({
    status: 204,
    description: 'API key deleted successfully',
  })
  @ApiResponse({ status: 404, description: 'API key not found' })
  async deleteApiKey(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: any): Promise<void> {
    await this.apiKeyService.deleteApiKey(id, user.id);
  }

  /**
   * Get expiring API keys
   */
  @Get('expiring/:days')
  @ApiOperation({ summary: 'Get API keys expiring within specified days' })
  @ApiParam({ name: 'days', description: 'Number of days to look ahead (default: 30)' })
  @ApiResponse({
    status: 200,
    description: 'Expiring API keys retrieved successfully',
    type: [ApiKeyResponseDto],
  })
  async getExpiringKeys(
    @Param('days', ParseIntPipe) days: number,
    @CurrentUser() user: any,
  ): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.apiKeyService.findExpiringKeys(user.id, ApiKeyController.dayRange(days));

    return apiKeys.map((key) =>
      plainToInstance(ApiKeyResponseDto, key, {
        excludeExtraneousValues: true,
      }),
    );
  }

  /**
   * Get unused API keys
   */
  @Get('unused/:days')
  @ApiOperation({ summary: 'Get API keys not used for specified days' })
  @ApiParam({ name: 'days', description: 'Number of days to look back (default: 90)' })
  @ApiResponse({
    status: 200,
    description: 'Unused API keys retrieved successfully',
    type: [ApiKeyResponseDto],
  })
  async getUnusedKeys(
    @Param('days', ParseIntPipe) days: number,
    @CurrentUser() user: any,
  ): Promise<ApiKeyResponseDto[]> {
    const apiKeys = await this.apiKeyService.findUnusedKeys(user.id, ApiKeyController.dayRange(days));

    return apiKeys.map((key) =>
      plainToInstance(ApiKeyResponseDto, key, {
        excludeExtraneousValues: true,
      }),
    );
  }

  /** Keys are managed with a user token only, so a key can never mint or widen another key. */
  private static rejectApiKeyCaller(request: any): void {
    if (request.apiKey) {
      throw new ForbiddenException('API keys cannot create or change API keys');
    }
  }

  private static dayRange(days: number): number {
    if (days < 1 || days > 3650) {
      throw new BadRequestException('days must be between 1 and 3650');
    }
    return days;
  }
}
