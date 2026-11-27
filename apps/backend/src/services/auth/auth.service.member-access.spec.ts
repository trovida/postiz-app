// The injected services are only DI types here; mock them so the test doesn't
// load the Prisma/upload module graph.
jest.mock('@gitroom/nestjs-libraries/database/prisma/users/users.service', () => ({ UsersService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/notifications/notification.service', () => ({ NotificationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/services/email.service', () => ({ EmailService: class {} }));
jest.mock('@gitroom/nestjs-libraries/newsletter/newsletter.service', () => ({ NewsletterService: class {} }));
jest.mock('@gitroom/backend/services/auth/providers/providers.manager', () => ({ AuthProviderManager: class {} }));

import { ForbiddenException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { MEMBER_ACCESS_DISABLED_ERROR } from '@gitroom/helpers/utils/sso.only';

// Trovida (P4 suspension): a suspended store owner's memberships are disabled
// (PUT /public/v1/trovida/member-access). A Trovida sign-in into that
// organisation is refused outright (403), instead of issuing a session the
// AuthMiddleware refuses on its first request and bouncing the browser back
// to sign-in.
describe('AuthService — Trovida sign-in with a disabled membership', () => {
  const member = (disabled: boolean) => [{ role: 'SUPERADMIN', disabled }];
  const users = { getUserByProvider: jest.fn() };
  const orgs = { getOrgsByUserId: jest.fn(), createOrgForUser: jest.fn() };
  const provider = {
    getToken: jest.fn().mockResolvedValue('shim-token'),
    getUser: jest.fn(),
    postLogin: jest.fn().mockResolvedValue(undefined),
  };
  const service = new AuthService(
    users as any,
    orgs as any,
    {} as any,
    {} as any,
    { getProvider: () => provider } as any
  );
  const signIn = () => service.checkExists('GENERIC', 'code', undefined, 's', 's');
  const providerSignIn = () =>
    (service as any).loginOrRegisterProvider('GENERIC', { providerToken: 'shim-token' }, 'ip', 'ua');

  const OLD_SECRET = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = 'test-only-secret';
  });
  afterAll(() => {
    if (OLD_SECRET === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = OLD_SECRET;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    users.getUserByProvider.mockResolvedValue({ id: 'owner', email: 'o@x.test' });
  });

  const expectRefused = async (p: Promise<unknown>) => {
    const err = await p.catch((e) => e);
    expect(err).toBeInstanceOf(ForbiddenException);
    expect((err as ForbiddenException).message).toBe(MEMBER_ACCESS_DISABLED_ERROR);
    expect(provider.postLogin).not.toHaveBeenCalled();
  };

  it('refuses a sign-in for the store whose organisation membership is disabled, with no session issued', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([{ id: 'org-store', apiKey: 'k', users: member(true) }]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's1', linkedOrgId: 'org-store' });
    await expectRefused(signIn());
  });

  it('refuses it even when the user has another, enabled organisation', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([
      { id: 'org-store', apiKey: 'k', users: member(true) },
      { id: 'org-other', apiKey: 'k2', users: member(false) },
    ]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's1', linkedOrgId: 'org-store' });
    await expectRefused(signIn());
  });

  it('refuses a sign-in for a suspended organisation even through an enabled membership', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([{ id: 'org-store', apiKey: 'k', trovidaSuspendedAt: new Date(), users: member(false) }]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's1', linkedOrgId: 'org-store' });
    await expectRefused(signIn());
  });

  it('refuses a sign-in with no store (older Trovida) when every membership is disabled', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([{ id: 'org-store', apiKey: 'k', users: member(true) }]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test' });
    await expectRefused(signIn());
  });

  it('refuses the register/login-with-provider route the same way', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([{ id: 'org-store', apiKey: 'k', users: member(true) }]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's1', linkedOrgId: 'org-store' });
    await expectRefused(providerSignIn());
  });

  it('still signs in to another store whose organisation is enabled', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([
      { id: 'org-store', apiKey: 'k', users: member(true) },
      { id: 'org-other', apiKey: 'k2', users: member(false) },
    ]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's2', linkedOrgId: 'org-other' });
    const r = await signIn();
    expect(r.jwt).toBeDefined();
    expect(r.orgId).toBe('org-other');
  });

  it('signs in again once access is restored', async () => {
    orgs.getOrgsByUserId.mockResolvedValue([{ id: 'org-store', apiKey: 'k', users: member(false) }]);
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 's1', linkedOrgId: 'org-store' });
    const r = await signIn();
    expect(r.jwt).toBeDefined();
    expect(r.orgId).toBe('org-store');
  });
});
