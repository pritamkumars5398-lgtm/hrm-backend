/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import {
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { SuperAdminAuthService } from './superadmin-auth.service';

describe('SuperAdminAuthService', () => {
  let service: SuperAdminAuthService;
  let mockPrisma: any;
  let mockJwt: any;
  let mockConfig: any;
  let mockAudit: any;
  let mockRes: any;

  beforeEach(() => {
    mockPrisma = {
      platformUser: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
    };
    mockJwt = {
      signAsync: jest.fn().mockResolvedValue('test_superadmin_jwt_token'),
    };
    mockConfig = {
      get: jest.fn().mockImplementation((key: string) => {
        if (key === 'SUPERADMIN_JWT_SECRET') return 'test_superadmin_secret';
        if (key === 'NODE_ENV') return 'development';
        return null;
      }),
    };
    mockAudit = {
      logAudit: jest.fn().mockResolvedValue(undefined),
    };
    mockRes = {
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
    const mockTotp: any = {
      generateSecret: jest.fn(),
      generateCode: jest.fn(),
      verifyToken: jest.fn(),
      generateBackupCodes: jest.fn(),
    };

    service = new SuperAdminAuthService(
      mockPrisma,
      mockJwt,
      mockConfig,
      mockAudit,
      mockTotp,
    );
  });

  describe('login', () => {
    it('successfully logs in with valid credentials, sets cookie, and logs audit', async () => {
      const passwordHash = await bcrypt.hash('CorrectPassword123!', 10);
      mockPrisma.platformUser.findUnique.mockResolvedValue({
        id: 'pu-1',
        email: 'owner@keystonehrm.com',
        name: 'Platform Owner',
        role: 'platform_owner',
        passwordHash,
        isActive: true,
        failedAttempts: 0,
        lockedUntil: null,
      });
      mockPrisma.platformUser.update.mockResolvedValue({});

      const result = await service.login(
        { email: 'owner@keystonehrm.com', password: 'CorrectPassword123!' },
        mockRes,
        '127.0.0.1',
      );

      expect(result.user.email).toBe('owner@keystonehrm.com');
      expect(result.token).toBe('test_superadmin_jwt_token');
      expect(mockRes.cookie).toHaveBeenCalled();
      expect(mockAudit.logAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'auth.login.success' }),
      );
    });

    it('rejects company user trying to log in at superadmin portal with clear error', async () => {
      mockPrisma.platformUser.findUnique.mockResolvedValue(null);
      mockPrisma.user.findUnique.mockResolvedValue({
        id: 'usr-1',
        email: 'employee@demo.com',
      });

      await expect(
        service.login(
          { email: 'employee@demo.com', password: 'AnyPassword' },
          mockRes,
          '127.0.0.1',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('rejects when account is deactivated', async () => {
      mockPrisma.platformUser.findUnique.mockResolvedValue({
        id: 'pu-2',
        email: 'inactive@keystonehrm.com',
        isActive: false,
      });

      await expect(
        service.login(
          { email: 'inactive@keystonehrm.com', password: 'pass' },
          mockRes,
          '127.0.0.1',
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('locks account after 5 consecutive failed password attempts', async () => {
      const passwordHash = await bcrypt.hash('CorrectPassword123!', 10);
      mockPrisma.platformUser.findUnique.mockResolvedValue({
        id: 'pu-3',
        email: 'target@keystonehrm.com',
        name: 'Target User',
        role: 'platform_owner',
        passwordHash,
        isActive: true,
        failedAttempts: 4, // 5th attempt is this one
        lockedUntil: null,
      });
      mockPrisma.platformUser.update.mockResolvedValue({});

      await expect(
        service.login(
          { email: 'target@keystonehrm.com', password: 'WrongPassword!' },
          mockRes,
          '127.0.0.1',
        ),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPrisma.platformUser.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            failedAttempts: 5,
            lockedUntil: expect.any(Date),
          }),
        }),
      );
    });

    it('rejects when account is currently in lockout period', async () => {
      const futureLockout = new Date(Date.now() + 10 * 60 * 1000);
      mockPrisma.platformUser.findUnique.mockResolvedValue({
        id: 'pu-4',
        email: 'locked@keystonehrm.com',
        isActive: true,
        failedAttempts: 5,
        lockedUntil: futureLockout,
      });

      await expect(
        service.login(
          { email: 'locked@keystonehrm.com', password: 'any' },
          mockRes,
          '127.0.0.1',
        ),
      ).rejects.toThrow(/temporarily locked/);
    });
  });

  describe('logout', () => {
    it('clears superadmin cookie and writes audit log', async () => {
      const result = await service.logout(
        mockRes,
        {
          sub: 'pu-1',
          email: 'owner@keystonehrm.com',
          name: 'Owner',
          role: 'platform_owner',
          type: 'superadmin',
        },
        '127.0.0.1',
      );

      expect(result.success).toBe(true);
      expect(mockRes.clearCookie).toHaveBeenCalledWith(
        'keystone_superadmin_token',
        expect.any(Object),
      );
      expect(mockAudit.logAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'auth.logout' }),
      );
    });
  });

  describe('forgotPassword and resetPassword', () => {
    it('generates reset token and logs mock email without revealing account presence', async () => {
      mockPrisma.platformUser.findUnique.mockResolvedValue({
        id: 'pu-1',
        email: 'owner@keystonehrm.com',
        name: 'Owner',
        role: 'platform_owner',
        isActive: true,
      });
      mockPrisma.platformUser.update.mockResolvedValue({});

      const response = await service.forgotPassword({
        email: 'owner@keystonehrm.com',
      });
      expect(response.message).toContain('dispatched');
      expect(mockPrisma.platformUser.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            resetToken: expect.any(String),
            resetTokenExpires: expect.any(Date),
          }),
        }),
      );
    });

    it('rejects resetPassword when token is invalid or expired', async () => {
      mockPrisma.platformUser.findFirst.mockResolvedValue(null);

      await expect(
        service.resetPassword({
          token: 'bad-token',
          password: 'NewPassword123!',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
