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

// Trovida: Trovida holds the organisation's API key to lift a suspension
// (PUT /public/v1/trovida/member-access). Rotating it while the organisation
// is suspended would lock Trovida out of the lift.
describe('UsersController.rotateApiKey — Trovida suspension', () => {
  const orgs = {
    isTrovidaSuspended: jest.fn(),
    updateApiKey: jest.fn().mockResolvedValue({ apiKey: 'new' }),
  };
  const controller = new UsersController(
    {} as any,
    {} as any,
    {} as any,
    orgs as any,
    {} as any,
    {} as any
  );

  it('refuses with 403 and keeps the key while the organisation is suspended', async () => {
    orgs.isTrovidaSuspended.mockResolvedValue(true);
    const err = await controller.rotateApiKey({ id: 'org-store' } as any).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(403);
    expect(orgs.isTrovidaSuspended).toHaveBeenCalledWith('org-store');
    expect(orgs.updateApiKey).not.toHaveBeenCalled();
  });

  it('rotates as before when it is not', async () => {
    orgs.isTrovidaSuspended.mockResolvedValue(false);
    await controller.rotateApiKey({ id: 'org-store' } as any);
    expect(orgs.updateApiKey).toHaveBeenCalledWith('org-store');
  });
});
