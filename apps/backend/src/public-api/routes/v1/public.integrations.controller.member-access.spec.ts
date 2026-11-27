// The injected services are only DI types here; mock them so the test doesn't
// load the Prisma/upload/AI module graph. OrganizationService and
// OrganizationRepository stay real: the test drives the real query shape
// against an in-memory UserOrganization table.
jest.mock('@gitroom/nestjs-libraries/database/prisma/prisma.service', () => ({ PrismaRepository: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/notifications/notification.service', () => ({ NotificationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/autopost/autopost.service', () => ({ AutopostService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/users/users.service', () => ({ UsersService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({ IntegrationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/posts/posts.service', () => ({ PostsService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/media/media.service', () => ({ MediaService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/clipping/clipping.service', () => ({ ClippingService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/admin-stats/admin-stats.service', () => ({ AdminStatsService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service', () => ({ OAuthService: class {} }));
jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({ IntegrationManager: class {}, socialIntegrationList: [] }));
jest.mock('@gitroom/nestjs-libraries/integrations/refresh.integration.service', () => ({ RefreshIntegrationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/integrations/social.abstract', () => ({ RefreshToken: class {} }));
jest.mock('@gitroom/nestjs-libraries/chat/validation.schemas.helper', () => ({ getValidationSchemas: jest.fn() }));
jest.mock('@gitroom/nestjs-libraries/chat/mastra.service', () => ({ MastraService: class {} }));
jest.mock('@gitroom/nestjs-libraries/upload/multer.stream.engine', () => ({ streamUploadOptions: () => ({}) }));
jest.mock('@gitroom/nestjs-libraries/redis/redis.service', () => ({ ioRedis: {} }));
jest.mock('@gitroom/backend/api/routes/posts.validation.exception', () => ({ PostValidationException: class {} }));
jest.mock('@gitroom/backend/services/auth/permissions/permissions.ability', () => ({ CheckPolicies: () => () => undefined }));
jest.mock('@gitroom/backend/services/auth/super.admin.guard', () => ({ SuperAdminGuard: class {} }));
jest.mock('@gitroom/nestjs-libraries/sentry/initialize.sentry', () => ({ setSentryUserContext: jest.fn() }));
jest.mock('@sentry/nestjs', () => ({ metrics: { count: jest.fn() } }));

import 'reflect-metadata';
import { HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PublicIntegrationsController } from './public.integrations.controller';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { OrganizationRepository } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { AuthMiddleware } from '@gitroom/backend/services/auth/auth.middleware';
import { PublicAuthMiddleware } from '@gitroom/backend/services/auth/public.auth.middleware';
import { HttpForbiddenException } from '@gitroom/nestjs-libraries/services/exception.filter';
import { AuthService } from '@gitroom/helpers/auth/auth.service';
import { MemberAccessDto } from '@gitroom/nestjs-libraries/dtos/users/member.access.dto';

// Trovida (P4 suspension): suspending a store owner must end their Postiz
// session and block re-entry; lifting restores it. Postiz sign-in JWTs never
// expire, so Trovida core-api calls PUT /public/v1/trovida/member-access with
// the organisation's API key, which flips UserOrganization.disabled for every
// membership of that organisation. AuthMiddleware then refuses the session.
describe('PUT /public/v1/trovida/member-access', () => {
  type Row = { userId: string; organizationId: string; role: string; disabled: boolean };
  let rows: Row[];
  const orgsTable = [
    { id: 'org-store', apiKey: 'key-store', deletedAt: null as Date | null },
    { id: 'org-other', apiKey: 'key-other', deletedAt: null as Date | null },
  ];

  // Implements exactly the Prisma calls the real repository makes here.
  const userOrganization = {
    updateMany: jest.fn(async ({ where, data }: any) => {
      const hit = rows.filter((r) =>
        Object.entries(where).every(([k, v]) => (r as any)[k] === v)
      );
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    }),
  };
  const organization = {
    findMany: jest.fn(async ({ where, include }: any) => {
      const userId = where.users.some.userId;
      return orgsTable
        .filter((o) => o.deletedAt === where.deletedAt)
        .filter((o) => rows.some((r) => r.organizationId === o.id && r.userId === userId))
        .map((o) => ({
          ...o,
          users: rows
            .filter((r) => r.organizationId === o.id && r.userId === include.users.where.userId)
            .map(({ disabled, role }) => ({ disabled, role })),
        }));
    }),
  };
  const repository = new OrganizationRepository(
    { model: { organization } } as any,
    { model: { userOrganization } } as any,
    {} as any
  );
  const organizations = new OrganizationService(repository, {} as any);
  (organizations as any).getOrgByApiKey = jest.fn(async (key: string) =>
    orgsTable.find((o) => o.apiKey === key) ?? null
  );
  const controller = new PublicIntegrationsController(
    {} as any, {} as any, {} as any, {} as any, {} as any,
    {} as any, {} as any, {} as any, organizations, {} as any
  );
  const usersService = {
    getUserById: jest.fn(async (id: string) => ({ id, email: `${id}@x.test`, activated: true })),
  };
  const authMiddleware = new AuthMiddleware(organizations, usersService as any);

  // A request as PublicAuthMiddleware leaves it for the org's own API key.
  const keyRequest = (orgId: string, extra: Record<string, unknown> = {}) =>
    ({ org: { id: orgId }, authOrgId: orgId, isOAuthApp: false, ...extra } as any);

  // The owner's browser session: a never-expiring JWT in the auth cookie.
  const OLD_SECRET = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-secret';
  });
  afterAll(() => {
    if (OLD_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = OLD_SECRET;
  });
  const session = (userId: string, showorg?: string) => {
    const req = {
      headers: {},
      cookies: { auth: AuthService.signJWT({ id: userId } as any), ...(showorg ? { showorg } : {}) },
    } as any;
    const next = jest.fn();
    return { req, next, run: () => authMiddleware.use(req, {} as any, next) };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    rows = [
      { userId: 'owner', organizationId: 'org-store', role: 'SUPERADMIN', disabled: false },
      { userId: 'staff', organizationId: 'org-store', role: 'USER', disabled: false },
      // the owner also belongs to another organisation (another store)
      { userId: 'owner', organizationId: 'org-other', role: 'SUPERADMIN', disabled: false },
      { userId: 'stranger', organizationId: 'org-other', role: 'SUPERADMIN', disabled: false },
    ];
  });

  it('disables every membership of the key\'s organisation, the owner (SUPERADMIN) included', async () => {
    const r = await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });
    expect(r).toEqual({ organizationId: 'org-store', disabled: true, memberships: 2 });
    expect(rows.filter((x) => x.organizationId === 'org-store').every((x) => x.disabled)).toBe(true);
  });

  it('leaves other organisations untouched, including the same user\'s membership there', async () => {
    await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });
    expect(rows.filter((x) => x.organizationId === 'org-other').map((x) => x.disabled)).toEqual([false, false]);
    expect(userOrganization.updateMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-store' },
      data: { disabled: true },
    });
  });

  it('ends an existing session on its next request once the only membership is disabled', async () => {
    const staff = session('staff');
    await staff.run();
    expect(staff.next).toHaveBeenCalledTimes(1);
    expect(staff.req.org.id).toBe('org-store');

    await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });

    const again = session('staff');
    await expect(again.run()).rejects.toBeInstanceOf(HttpForbiddenException);
    expect(again.next).not.toHaveBeenCalled();
  });

  it('keeps a member of several organisations out of the disabled one, even when it is the selected one', async () => {
    await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });
    const owner = session('owner', 'org-store');
    await owner.run();
    expect(owner.next).toHaveBeenCalledTimes(1);
    expect(owner.req.org.id).toBe('org-other');
  });

  it('restores access on enable, and both calls are idempotent', async () => {
    await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });
    const twice = await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: true });
    expect(twice).toEqual({ organizationId: 'org-store', disabled: true, memberships: 2 });

    const r = await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: false });
    await controller.setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store'), { disabled: false });
    expect(r).toEqual({ organizationId: 'org-store', disabled: false, memberships: 2 });
    expect(rows.every((x) => !x.disabled)).toBe(true);

    const staff = session('staff');
    await staff.run();
    expect(staff.req.org.id).toBe('org-store');
  });

  it('refuses an OAuth-app token (403) and changes nothing', async () => {
    const err = await controller
      .setMemberAccess({ id: 'org-store' } as any, keyRequest('org-store', { isOAuthApp: true }), { disabled: true })
      .catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(403);
    expect(userOrganization.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a super-admin override of another organisation (x-postiz-org) and changes nothing', async () => {
    const err = await controller
      .setMemberAccess({ id: 'org-other' } as any, keyRequest('org-store', { org: { id: 'org-other' } }), { disabled: true })
      .catch((e) => e);
    expect((err as HttpException).getStatus()).toBe(403);
    expect(rows.every((x) => !x.disabled)).toBe(true);
  });

  it('requires a boolean `disabled` in the body', () => {
    expect(validateSync(plainToInstance(MemberAccessDto, {}))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(MemberAccessDto, { disabled: 'true' }))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(MemberAccessDto, { disabled: false }))).toHaveLength(0);
  });

  describe('API key (PublicAuthMiddleware)', () => {
    const publicAuth = new PublicAuthMiddleware(organizations, {} as any);
    const call = async (authorization?: string) => {
      const res: any = { status: jest.fn(() => res), json: jest.fn(() => res) };
      const next = jest.fn();
      const req: any = { headers: authorization ? { authorization } : {} };
      await publicAuth.use(req, res, next);
      return { res, next, req };
    };

    it('answers 401 for a bad key and never reaches the route', async () => {
      const { res, next } = await call('not-a-key');
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('answers 401 with no key', async () => {
      const { res, next } = await call();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('passes the org\'s own key through as that organisation', async () => {
      const { next, req } = await call('key-store');
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.authOrgId).toBe('org-store');
      expect(req.org.id).toBe('org-store');
    });
  });
});
