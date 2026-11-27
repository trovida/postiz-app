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
// access and block re-entry; lifting restores it. Postiz sign-in JWTs never
// expire, so Trovida core-api calls PUT /public/v1/trovida/member-access with
// the organisation's API key AND the Trovida secret: it flags the
// organisation (every access path refuses it) and disables its memberships.
describe('PUT /public/v1/trovida/member-access', () => {
  type Row = { userId: string; organizationId: string; role: string; disabled: boolean; disabledByTrovida: boolean };
  type Org = { id: string; apiKey: string; deletedAt: Date | null; trovidaSuspendedAt: Date | null };
  let rows: Row[];
  let orgsTable: Org[];
  const SECRET = 'trovida-test-secret';
  const matches = (r: any, where: any) =>
    Object.entries(where).every(([k, v]) =>
      v && typeof v === 'object' && 'not' in (v as any) ? r[k] !== (v as any).not : r[k] === v
    );

  // Implements exactly the Prisma calls the real repository makes here.
  const userOrganization = {
    updateMany: jest.fn(async ({ where, data }: any) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    }),
    count: jest.fn(async ({ where }: any) => rows.filter((r) => matches(r, where)).length),
  };
  const organization = {
    updateMany: jest.fn(async ({ where, data }: any) => {
      const hit = orgsTable.filter((o) => matches(o, where));
      hit.forEach((o) => Object.assign(o, data));
      return { count: hit.length };
    }),
    findUnique: jest.fn(async ({ where }: any) => orgsTable.find((o) => o.id === where.id) ?? null),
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

  // A request as PublicAuthMiddleware leaves it for the org's own API key,
  // sent by Trovida (with its secret) unless `headers` says otherwise.
  const keyRequest = (orgId: string, extra: Record<string, unknown> = {}) =>
    ({
      org: { id: orgId },
      authOrgId: orgId,
      isOAuthApp: false,
      headers: { 'x-trovida-member-access-key': SECRET },
      ...extra,
    } as any);
  const setAccess = (disabled: boolean, req = keyRequest('org-store')) =>
    controller.setMemberAccess({ id: req.org.id } as any, req, { disabled });

  // The owner's browser session: a never-expiring JWT in the auth cookie.
  const OLD_SECRET = process.env.JWT_SECRET;
  const OLD_KEY = process.env.TROVIDA_MEMBER_ACCESS_KEY;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-secret';
  });
  afterAll(() => {
    if (OLD_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = OLD_SECRET;
    if (OLD_KEY === undefined) delete process.env.TROVIDA_MEMBER_ACCESS_KEY;
    else process.env.TROVIDA_MEMBER_ACCESS_KEY = OLD_KEY;
  });
  const session = (userId: string, showorg?: string) => {
    const req = {
      headers: {},
      cookies: { auth: AuthService.signJWT({ id: userId } as any), ...(showorg ? { showorg } : {}) },
    } as any;
    const next = jest.fn();
    return { req, next, run: () => authMiddleware.use(req, {} as any, next) };
  };
  const statusOf = (err: unknown) => (err as HttpException).getStatus();

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.TROVIDA_MEMBER_ACCESS_KEY = SECRET;
    orgsTable = [
      { id: 'org-store', apiKey: 'key-store', deletedAt: null, trovidaSuspendedAt: null },
      { id: 'org-other', apiKey: 'key-other', deletedAt: null, trovidaSuspendedAt: null },
    ];
    rows = [
      { userId: 'owner', organizationId: 'org-store', role: 'SUPERADMIN', disabled: false, disabledByTrovida: false },
      { userId: 'staff', organizationId: 'org-store', role: 'USER', disabled: false, disabledByTrovida: false },
      // disabled by an admin before the suspension
      { userId: 'ex-staff', organizationId: 'org-store', role: 'USER', disabled: true, disabledByTrovida: false },
      // the owner also belongs to another organisation (another store)
      { userId: 'owner', organizationId: 'org-other', role: 'SUPERADMIN', disabled: false, disabledByTrovida: false },
      { userId: 'stranger', organizationId: 'org-other', role: 'SUPERADMIN', disabled: false, disabledByTrovida: false },
    ];
  });

  it('flags the organisation and disables every enabled membership, the owner (SUPERADMIN) included', async () => {
    const r = await setAccess(true);
    expect(r).toMatchObject({ organizationId: 'org-store', disabled: true, memberships: 2 });
    expect(r.suspendedAt).toBeInstanceOf(Date);
    expect(orgsTable[0].trovidaSuspendedAt).toBeInstanceOf(Date);
    expect(rows.filter((x) => x.organizationId === 'org-store').every((x) => x.disabled)).toBe(true);
  });

  it('leaves other organisations untouched, including the same user\'s membership there', async () => {
    await setAccess(true);
    expect(orgsTable[1].trovidaSuspendedAt).toBeNull();
    expect(rows.filter((x) => x.organizationId === 'org-other').map((x) => x.disabled)).toEqual([false, false]);
  });

  it('ends an existing session on its next request', async () => {
    const staff = session('staff');
    await staff.run();
    expect(staff.req.org.id).toBe('org-store');

    await setAccess(true);

    const again = session('staff');
    await expect(again.run()).rejects.toBeInstanceOf(HttpForbiddenException);
    expect(again.next).not.toHaveBeenCalled();
  });

  it('refuses a session into a suspended organisation even through a membership that is still enabled', async () => {
    orgsTable[0].trovidaSuspendedAt = new Date();
    const staff = session('staff');
    await expect(staff.run()).rejects.toBeInstanceOf(HttpForbiddenException);
  });

  it('keeps a member of several organisations out of the suspended one, even when it is the selected one', async () => {
    await setAccess(true);
    const owner = session('owner', 'org-store');
    await owner.run();
    expect(owner.next).toHaveBeenCalledTimes(1);
    expect(owner.req.org.id).toBe('org-other');
  });

  it('lift restores only what the suspension disabled; an admin-disabled member stays disabled', async () => {
    await setAccess(true);
    const r = await setAccess(false);
    expect(r).toEqual({ organizationId: 'org-store', disabled: false, suspendedAt: null, memberships: 0 });
    expect(orgsTable[0].trovidaSuspendedAt).toBeNull();
    const state = Object.fromEntries(
      rows.filter((x) => x.organizationId === 'org-store').map((x) => [x.userId, x.disabled])
    );
    expect(state).toEqual({ owner: false, staff: false, 'ex-staff': true });

    const staff = session('staff');
    await staff.run();
    expect(staff.req.org.id).toBe('org-store');
  });

  it('is idempotent both ways and keeps the original suspension time', async () => {
    const first = await setAccess(true);
    const second = await setAccess(true);
    expect(second).toEqual(first);
    await setAccess(false);
    expect(await setAccess(false)).toEqual({ organizationId: 'org-store', disabled: false, suspendedAt: null, memberships: 0 });
  });

  it('a billing change (Stripe) never re-enables a membership the suspension disabled', async () => {
    await setAccess(true);
    await organizations.disableOrEnableNonSuperAdminUsers('org-store', false);
    expect(rows.find((x) => x.userId === 'staff')!.disabled).toBe(true);
  });

  it('the API key holder (the owner reads it on /user/self) can\'t lift the suspension without the Trovida secret', async () => {
    await setAccess(true);
    for (const headers of [{}, { 'x-trovida-member-access-key': 'guess' }]) {
      const err = await setAccess(false, keyRequest('org-store', { headers })).catch((e) => e);
      expect(statusOf(err)).toBe(403);
    }
    expect(orgsTable[0].trovidaSuspendedAt).toBeInstanceOf(Date);
    expect(rows.find((x) => x.userId === 'owner' && x.organizationId === 'org-store')!.disabled).toBe(true);
  });

  it('fails closed (503) when TROVIDA_MEMBER_ACCESS_KEY is unset or blank, whatever is sent', async () => {
    for (const value of [undefined, '', '   ']) {
      if (value === undefined) delete process.env.TROVIDA_MEMBER_ACCESS_KEY;
      else process.env.TROVIDA_MEMBER_ACCESS_KEY = value;
      const err = await setAccess(true, keyRequest('org-store', { headers: { 'x-trovida-member-access-key': value ?? '' } })).catch((e) => e);
      expect(statusOf(err)).toBe(503);
    }
    expect(organization.updateMany).not.toHaveBeenCalled();
    expect(userOrganization.updateMany).not.toHaveBeenCalled();
  });

  it('refuses an OAuth-app token (403) and changes nothing', async () => {
    const err = await setAccess(true, keyRequest('org-store', { isOAuthApp: true })).catch((e) => e);
    expect(statusOf(err)).toBe(403);
    expect(userOrganization.updateMany).not.toHaveBeenCalled();
  });

  it('refuses a super-admin override of another organisation (x-postiz-org) and changes nothing', async () => {
    const err = await setAccess(true, keyRequest('org-store', { org: { id: 'org-other' } })).catch((e) => e);
    expect(statusOf(err)).toBe(403);
    expect(rows.every((x) => x.disabled === (x.userId === 'ex-staff'))).toBe(true);
  });

  it('requires a boolean `disabled` in the body', () => {
    expect(validateSync(plainToInstance(MemberAccessDto, {}))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(MemberAccessDto, { disabled: 'true' }))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(MemberAccessDto, { disabled: false }))).toHaveLength(0);
  });

  describe('API key and OAuth apps (PublicAuthMiddleware)', () => {
    const oauth = {
      getOrgByOAuthToken: jest.fn(async (token: string) =>
        token === 'pos_app' ? { organization: orgsTable[0] } : null
      ),
    };
    const publicAuth = new PublicAuthMiddleware(organizations, oauth as any);
    const call = async (authorization?: string, headers: Record<string, string> = {}) => {
      const res: any = { status: jest.fn(() => res), json: jest.fn(() => res) };
      const next = jest.fn();
      const req: any = { headers: { ...(authorization ? { authorization } : {}), ...headers } };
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
    });

    it('refuses the API key of a suspended organisation (403): no posting, scheduling or reading', async () => {
      await setAccess(true);
      const { res, next } = await call('key-store');
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('refuses a previously authorised OAuth app of a suspended organisation (403)', async () => {
      await setAccess(true);
      const { res, next } = await call('pos_app');
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('still lets Trovida (key + secret) through while suspended, to pause posts and lift', async () => {
      await setAccess(true);
      const wrong = await call('key-store', { 'x-trovida-member-access-key': 'guess' });
      expect(wrong.next).not.toHaveBeenCalled();
      const { next, req } = await call('key-store', { 'x-trovida-member-access-key': SECRET });
      expect(next).toHaveBeenCalledTimes(1);
      expect(req.org.id).toBe('org-store');
    });

    it('leaves other organisations\' keys working', async () => {
      await setAccess(true);
      const { next } = await call('key-other');
      expect(next).toHaveBeenCalledTimes(1);
    });
  });
});
