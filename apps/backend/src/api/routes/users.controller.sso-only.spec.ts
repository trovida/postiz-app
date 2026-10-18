// The injected services are only DI types here; mock them so the test doesn't
// load the Prisma/Stripe module graph.
jest.mock('@gitroom/nestjs-libraries/database/prisma/subscriptions/subscription.service', () => ({ SubscriptionService: class {} }));
jest.mock('@gitroom/nestjs-libraries/services/payment/payment.service', () => ({ PaymentService: class {} }));
jest.mock('@gitroom/backend/services/auth/auth.service', () => ({ AuthService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/users/users.service', () => ({ UsersService: class {} }));
jest.mock('@gitroom/nestjs-libraries/track/track.service', () => ({ TrackService: class {} }));
jest.mock('@gitroom/nestjs-libraries/services/exception.filter', () => ({ HttpForbiddenException: class extends Error {} }));

import { HttpException } from '@nestjs/common';
import { UsersController } from './users.controller';

// Trovida: the Postiz account is created and linked from the store's Trovida
// dashboard. In SSO-only mode the settings page hides "Delete account"; this
// check is what stops a direct API call from orphaning stores.postiz_org_id.
describe('UsersController.deleteAccount — POSTIZ_SSO_ONLY', () => {
  const OLD = process.env.POSTIZ_SSO_ONLY;
  const users = { getOrgsToDeleteForAccount: jest.fn().mockResolvedValue([]) };
  const payments = { cancelAllSubscriptions: jest.fn() };
  const controller = new UsersController(
    {} as any,
    payments as any,
    {} as any,
    {} as any,
    users as any,
    {} as any
  );
  const req = { cookies: {}, headers: {} } as any;
  const res = { cookie: jest.fn(), header: jest.fn(), status: jest.fn() } as any;

  beforeEach(() => jest.clearAllMocks());
  afterAll(() => {
    if (OLD === undefined) delete process.env.POSTIZ_SSO_ONLY;
    else process.env.POSTIZ_SSO_ONLY = OLD;
  });

  it('refuses with 403 and touches nothing', async () => {
    process.env.POSTIZ_SSO_ONLY = 'true';
    const err = await controller
      .deleteAccount({ id: 'u1' } as any, req, res)
      .catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(403);
    expect(users.getOrgsToDeleteForAccount).not.toHaveBeenCalled();
    expect(payments.cancelAllSubscriptions).not.toHaveBeenCalled();
  });

  it('still reaches the delete flow when SSO-only is off', async () => {
    process.env.POSTIZ_SSO_ONLY = 'false';
    await controller.deleteAccount({ id: 'u1' } as any, req, res).catch(() => undefined);
    expect(users.getOrgsToDeleteForAccount).toHaveBeenCalledWith('u1');
  });
});
