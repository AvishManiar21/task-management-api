import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { TeamService } from './team.service';
import { TeamRepository } from './team.repository';
import { UserRepository } from '../user/user.repository';
import { TransactionManager } from '@common/infrastructure/database/transaction-manager.service';
import { Team } from './team.entity';
import { User } from '../user/user.entity';
import { CreateTeamDto } from '../user/dto/create-team.dto';

describe('TeamService', () => {
  let service: TeamService;
  let teamRepo: jest.Mocked<TeamRepository>;
  let userRepo: jest.Mocked<UserRepository>;
  let em: { save: jest.Mock; softDelete: jest.Mock };

  const createMockTeam = (name: string): Team =>
    ({
      id: 'team-123',
      name,
      description: `${name} team`,
      createdAt: new Date(),
      updatedAt: new Date(),
    }) as unknown as Team;

  const createMockUser = (id: string, teamId: string | null): User =>
    ({ id, email: `${id}@example.com`, teamId, isActive: true }) as unknown as User;

  beforeEach(async () => {
    em = { save: jest.fn(), softDelete: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TeamService,
        {
          provide: TeamRepository,
          useValue: {
            findByName: jest.fn(),
            findOne: jest.fn(),
            create: jest.fn((data) => data),
            save: jest.fn(async (team) => team),
            findAllTeams: jest.fn(),
          },
        },
        { provide: UserRepository, useValue: { findByTeamId: jest.fn() } },
        { provide: TransactionManager, useValue: { run: jest.fn((cb) => cb(em)) } },
      ],
    }).compile();

    service = module.get(TeamService);
    teamRepo = module.get(TeamRepository);
    userRepo = module.get(UserRepository);
  });

  describe('createTeam', () => {
    it('creates a team recording its creator', async () => {
      const dto: CreateTeamDto = { name: 'Engineering', description: 'Engineering team' };
      teamRepo.findByName.mockResolvedValue(null);

      const result = await service.createTeam(dto, 'admin-123');

      expect(teamRepo.findByName).toHaveBeenCalledWith('Engineering');
      expect(teamRepo.create).toHaveBeenCalledWith({
        name: 'Engineering',
        description: 'Engineering team',
        createdBy: 'admin-123',
      });
      expect(result).toMatchObject({ name: 'Engineering', createdBy: 'admin-123' });
    });

    it('stores a null description when none is given', async () => {
      teamRepo.findByName.mockResolvedValue(null);

      await service.createTeam({ name: 'Ops' } as CreateTeamDto, 'admin-123');

      expect(teamRepo.create).toHaveBeenCalledWith(expect.objectContaining({ description: null }));
    });

    it('throws ConflictException if the name is taken', async () => {
      teamRepo.findByName.mockResolvedValue(createMockTeam('Engineering'));

      await expect(service.createTeam({ name: 'Engineering' } as CreateTeamDto, 'admin-123')).rejects.toThrow(
        ConflictException,
      );
      expect(teamRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('updateTeam', () => {
    it('updates name and description', async () => {
      teamRepo.findOne.mockResolvedValue(createMockTeam('Engineering'));
      teamRepo.findByName.mockResolvedValue(null);

      const result = await service.updateTeam('team-123', { name: 'Platform', description: 'new' }, 'admin-123');

      expect(result).toMatchObject({ name: 'Platform', description: 'new' });
    });

    it('throws NotFoundException if the team does not exist', async () => {
      teamRepo.findOne.mockResolvedValue(null);

      await expect(service.updateTeam('missing', { name: 'X' }, 'admin-123')).rejects.toThrow(NotFoundException);
    });

    it('throws ConflictException if the new name is taken', async () => {
      teamRepo.findOne.mockResolvedValue(createMockTeam('Engineering'));
      teamRepo.findByName.mockResolvedValue({ ...createMockTeam('Marketing'), id: 'team-456' } as Team);

      await expect(service.updateTeam('team-123', { name: 'Marketing' }, 'admin-123')).rejects.toThrow(
        ConflictException,
      );
      expect(teamRepo.save).not.toHaveBeenCalled();
    });

    it('does not check for conflicts when the name is unchanged', async () => {
      teamRepo.findOne.mockResolvedValue(createMockTeam('Engineering'));

      await service.updateTeam('team-123', { name: 'Engineering' }, 'admin-123');

      expect(teamRepo.findByName).not.toHaveBeenCalled();
    });
  });

  describe('deleteTeam', () => {
    it('unassigns every member and soft deletes the team', async () => {
      const members = [createMockUser('user-1', 'team-123'), createMockUser('user-2', 'team-123')];
      teamRepo.findOne.mockResolvedValue(createMockTeam('Engineering'));
      userRepo.findByTeamId.mockResolvedValue(members);

      await service.deleteTeam('team-123', 'admin-123');

      expect(em.save).toHaveBeenCalledTimes(2);
      expect(members.every((m) => m.teamId === null)).toBe(true);
      expect(em.softDelete).toHaveBeenCalledWith(Team, { id: 'team-123' });
    });

    it('throws NotFoundException if the team does not exist', async () => {
      teamRepo.findOne.mockResolvedValue(null);

      await expect(service.deleteTeam('missing', 'admin-123')).rejects.toThrow(NotFoundException);
      expect(em.softDelete).not.toHaveBeenCalled();
    });
  });

  describe('getTeamMembers', () => {
    it('returns the members of an existing team', async () => {
      const members = [createMockUser('user-1', 'team-123')];
      teamRepo.findOne.mockResolvedValue(createMockTeam('Engineering'));
      userRepo.findByTeamId.mockResolvedValue(members);

      await expect(service.getTeamMembers('team-123')).resolves.toEqual(members);
    });

    it('throws NotFoundException if the team does not exist', async () => {
      teamRepo.findOne.mockResolvedValue(null);

      await expect(service.getTeamMembers('missing')).rejects.toThrow(NotFoundException);
    });
  });

  describe('getAllTeams', () => {
    it('returns all teams', async () => {
      const teams = [createMockTeam('Engineering'), createMockTeam('Marketing')];
      teamRepo.findAllTeams.mockResolvedValue(teams);

      await expect(service.getAllTeams()).resolves.toEqual(teams);
    });
  });
});
