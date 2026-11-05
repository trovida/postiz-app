// The injected services are only DI types here; mock them so the test doesn't
// load the Prisma/upload module graph.
jest.mock('@gitroom/nestjs-libraries/database/prisma/users/users.service', () => ({ UsersService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/notifications/notification.service', () => ({ NotificationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/services/email.service', () => ({ EmailService: class {} }));
jest.mock('@gitroom/nestjs-libraries/newsletter/newsletter.service', () => ({ NewsletterService: class {} }));
jest.mock('@gitroom/backend/services/auth/providers/providers.manager', () => ({ AuthProviderManager: class {} }));

import { AuthService } from './auth.service';

// Trovida (I34, 2026-11-05): a sign-in from Trovida is for one store. Postiz
// used to report the user's first organisation on every sign-in, so a
// merchant's second store got linked to the first store's organisation and
// API key. It now opens the organisation Trovida says the store has, or
// creates one for a store that has none.
describe('AuthService — store-scoped Trovida sign-in', () => {
  const orgA = { id: 'org-A', apiKey: 'key-A', users: [{ role: 'SUPERADMIN', disabled: false }] };
  const orgB = { id: 'org-B', apiKey: 'key-B', users: [{ role: 'SUPERADMIN', disabled: false }] };
  const users = { getUserByProvider: jest.fn() };
  const orgs = {
    getOrgsByUserId: jest.fn(),
    createOrgForUser: jest.fn(),
  };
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
    users.getUserByProvider.mockResolvedValue({ id: 'user-1', email: 'o@x.test' });
    orgs.getOrgsByUserId.mockResolvedValue([orgA, orgB]);
    orgs.createOrgForUser.mockResolvedValue({ id: 'org-new', apiKey: 'key-new' });
  });

  it('opens and reports the organisation the store is linked to, not the first one', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 'store-B', linkedOrgId: 'org-B' });
    const r = await signIn();
    expect(provider.postLogin).toHaveBeenCalledWith('shim-token', 'org-B', 'key-B');
    expect(r.orgId).toBe('org-B');
    expect(orgs.createOrgForUser).not.toHaveBeenCalled();
  });

  it('reports nothing when the store is linked to an organisation this user is not in', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 'store-C', linkedOrgId: 'org-of-someone-else' });
    const r = await signIn();
    expect(provider.postLogin).not.toHaveBeenCalled();
    expect(r.orgId).toBeUndefined();
  });

  it('creates an organisation named after a store that has none, and reports it', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 'store-D', storeName: 'Joes Coffee', linkedOrgId: null });
    const r = await signIn();
    expect(orgs.createOrgForUser).toHaveBeenCalledWith('user-1', 'Joes Coffee');
    expect(provider.postLogin).toHaveBeenCalledWith('shim-token', 'org-new', 'key-new');
    expect(r.orgId).toBe('org-new');
  });

  it('neither creates nor reports when Trovida could not say which organisation the store has', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 'store-E' });
    const r = await signIn();
    expect(orgs.createOrgForUser).not.toHaveBeenCalled();
    expect(provider.postLogin).not.toHaveBeenCalled();
    expect(r.orgId).toBeUndefined();
  });

  it('keeps the old behaviour (first owned organisation) when Trovida sends no store', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test' });
    const r = await signIn();
    expect(provider.postLogin).toHaveBeenCalledWith('shim-token', 'org-A', 'key-A');
    expect(r.orgId).toBe('org-A');
  });

  it('never fails the sign-in when reporting fails', async () => {
    provider.getUser.mockResolvedValue({ id: 'sub', email: 'o@x.test', storeId: 'store-B', linkedOrgId: 'org-B' });
    provider.postLogin.mockRejectedValueOnce(new Error('network'));
    const r = await signIn();
    expect(r.jwt).toBeDefined();
    expect(r.orgId).toBeUndefined();
  });
});
