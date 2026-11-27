// The injected services are only DI types here; mock them so the test doesn't
// load Prisma, Temporal or the provider graph.
jest.mock('nestjs-temporal-core', () => ({
  Activity: () => () => undefined,
  ActivityMethod: () => () => undefined,
  TemporalService: class {},
}));
jest.mock('@gitroom/nestjs-libraries/database/prisma/posts/posts.service', () => ({ PostsService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/notifications/notification.service', () => ({ NotificationService: class {}, NotificationType: {} }));
jest.mock('@gitroom/nestjs-libraries/integrations/integration.manager', () => ({ IntegrationManager: class {} }));
jest.mock('@gitroom/nestjs-libraries/integrations/refresh.integration.service', () => ({ RefreshIntegrationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/integrations/integration.service', () => ({ IntegrationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/webhooks/webhooks.service', () => ({ WebhooksService: class {} }));
jest.mock('@gitroom/nestjs-libraries/dtos/webhooks/ssrf.safe.dispatcher', () => ({ getSsrfSafeDispatcher: jest.fn() }));
jest.mock('@gitroom/nestjs-libraries/temporal/temporal.search.attribute', () => ({ organizationId: {}, postId: {} }));
jest.mock('@gitroom/nestjs-libraries/temporal/temporal.heartbeat', () => ({ setHeartbeatDetails: jest.fn(), withHeartbeat: jest.fn() }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service', () => ({ SubscriptionService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/integrations/social.abstract', () => ({ BadBody: class {}, Disconnect: class {}, RefreshToken: class {} }));

import { PostActivity } from './post.activity';

// Trovida (defence in depth): nothing publishes while the store owner is
// suspended in Trovida, including a post scheduled before the suspension
// whose workflow is already sleeping until its publish time. Both activities
// the post workflows read the post through refuse it.
describe('PostActivity — Trovida-suspended organisation', () => {
  const post = { id: 'p1', organizationId: 'org-store', publishDate: new Date().toISOString(), deletedAt: null, parentPostId: null };
  const posts = {
    getPostById: jest.fn().mockResolvedValue(post),
    getPostsRecursively: jest.fn().mockResolvedValue([post]),
  };
  const orgs = { isTrovidaSuspended: jest.fn() };
  const activity = new PostActivity(
    posts as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    orgs as any
  );
  const OLD_STRIPE = process.env.STRIPE_SECRET_KEY;
  beforeAll(() => delete process.env.STRIPE_SECRET_KEY);
  afterAll(() => {
    if (OLD_STRIPE !== undefined) process.env.STRIPE_SECRET_KEY = OLD_STRIPE;
  });
  beforeEach(() => jest.clearAllMocks());

  it('getPost returns nothing for a suspended organisation and never loads the post', async () => {
    orgs.isTrovidaSuspended.mockResolvedValue(true);
    expect(await activity.getPost('org-store', 'p1')).toBe(false);
    expect(orgs.isTrovidaSuspended).toHaveBeenCalledWith('org-store');
    expect(posts.getPostById).not.toHaveBeenCalled();
  });

  it('getPostsList (read after the scheduling sleep) returns nothing for a suspended organisation', async () => {
    orgs.isTrovidaSuspended.mockResolvedValue(true);
    expect(await activity.getPostsList('org-store', 'p1')).toEqual([]);
    expect(posts.getPostsRecursively).not.toHaveBeenCalled();
  });

  it('loads the post as before otherwise', async () => {
    orgs.isTrovidaSuspended.mockResolvedValue(false);
    expect(await activity.getPost('org-store', 'p1')).toMatchObject({ id: 'p1' });
    expect((await activity.getPostsList('org-store', 'p1'))[0]).toMatchObject({ id: 'p1' });
  });
});
