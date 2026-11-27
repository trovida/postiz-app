import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Provider, User } from '@prisma/client';
import { CreateOrgUserDto } from '@gitroom/nestjs-libraries/dtos/auth/create.org.user.dto';
import { LoginUserDto } from '@gitroom/nestjs-libraries/dtos/auth/login.user.dto';
import { UsersService } from '@gitroom/nestjs-libraries/database/prisma/users/users.service';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { AuthService as AuthChecker } from '@gitroom/helpers/auth/auth.service';
import { AuthProviderManager } from '@gitroom/backend/services/auth/providers/providers.manager';
import dayjs from 'dayjs';
import { ProviderUser } from '@gitroom/backend/services/auth/providers.interface';
import { NotificationService } from '@gitroom/nestjs-libraries/database/prisma/notifications/notification.service';
import { ForgotReturnPasswordDto } from '@gitroom/nestjs-libraries/dtos/auth/forgot-return.password.dto';
import { EmailService } from '@gitroom/nestjs-libraries/services/email.service';
import { NewsletterService } from '@gitroom/nestjs-libraries/newsletter/newsletter.service';
import {
  isAllowedSsoProvider,
  isSsoOnly,
  MEMBER_ACCESS_DISABLED_ERROR,
  SSO_ONLY_ERROR,
} from '@gitroom/helpers/utils/sso.only';

@Injectable()
export class AuthService {
  constructor(
    private _userService: UsersService,
    private _organizationService: OrganizationService,
    private _notificationService: NotificationService,
    private _emailService: EmailService,
    private _providerManager: AuthProviderManager
  ) {}
  async canRegister(provider: string) {
    if (isSsoOnly()) {
      return isAllowedSsoProvider(provider);
    }
    if (
      process.env.DISABLE_REGISTRATION !== 'true' ||
      provider === Provider.GENERIC
    ) {
      return true;
    }

    return (await this._organizationService.getCount()) === 0;
  }

  async routeAuth(
    provider: Provider,
    body: CreateOrgUserDto | LoginUserDto,
    ip: string,
    userAgent: string,
    addToOrg?: boolean | { orgId: string; role: 'USER' | 'ADMIN'; id: string }
  ) {
    if (!isAllowedSsoProvider(provider)) {
      throw new Error(SSO_ONLY_ERROR);
    }
    if (provider === Provider.LOCAL) {
      if (process.env.DISALLOW_PLUS && body.email.includes('+')) {
        throw new Error('Email with plus sign is not allowed');
      }
      if (body instanceof CreateOrgUserDto) {
        body.email = body.email.toLowerCase();
      }
      const user = await this._userService.getUserByEmail(body.email);
      if (body instanceof CreateOrgUserDto) {
        if (user) {
          throw new Error('Email already exists');
        }

        if (!(await this.canRegister(provider))) {
          throw new Error('Registration is disabled');
        }

        const create = await this._organizationService.createOrgAndUser(
          body,
          ip,
          userAgent
        );

        const addedOrg =
          addToOrg && typeof addToOrg !== 'boolean'
            ? await this._organizationService.addUserToOrg(
                create.users[0].user.id,
                addToOrg.id,
                addToOrg.orgId,
                addToOrg.role
              )
            : false;

        const obj = { addedOrg, jwt: await this.jwt(create.users[0].user) };
        await this._emailService.sendEmail(
          body.email,
          'Activate your account',
          `Click <a href="${process.env.FRONTEND_URL}/auth/activate/${obj.jwt}">here</a> to activate your account`,
          'top'
        );
        return obj;
      }

      if (!user || !AuthChecker.comparePassword(body.password, user.password)) {
        throw new Error('Invalid user name or password');
      }

      if (!user.activated) {
        throw new Error('User is not activated');
      }

      return { addedOrg: false, jwt: await this.jwt(user) };
    }

    const { user, orgId } = await this.loginOrRegisterProvider(
      provider,
      body as CreateOrgUserDto,
      ip,
      userAgent
    );

    const addedOrg =
      addToOrg && typeof addToOrg !== 'boolean'
        ? await this._organizationService.addUserToOrg(
            user.id,
            addToOrg.id,
            addToOrg.orgId,
            addToOrg.role
          )
        : // Trovida SSO: open the organisation of the store this sign-in is for.
        orgId
        ? ({ organizationId: orgId } as const)
        : false;
    return { addedOrg, jwt: await this.jwt(user) };
  }

  public getOrgFromCookie(cookie?: string) {
    if (!cookie) {
      return false;
    }

    try {
      const getOrg: any = AuthChecker.verifyJWT(cookie);
      if (dayjs(getOrg.timeLimit).isBefore(dayjs())) {
        return false;
      }

      return getOrg as {
        email: string;
        role: 'USER' | 'ADMIN';
        orgId: string;
        id: string;
      };
    } catch (err) {
      return false;
    }
  }

  private async loginOrRegisterProvider(
    provider: Provider,
    body: CreateOrgUserDto,
    ip: string,
    userAgent: string
  ) {
    const providerInstance = this._providerManager.getProvider(provider);
    const providerUser = await providerInstance.getUser(body.providerToken);

    if (!providerUser) {
      throw new Error('Invalid provider token');
    }

    const user = await this._userService.getUserByProvider(
      providerUser.id,
      provider
    );
    if (user) {
      await this.assertMemberAccess(user.id, providerUser);
      const orgId = await this.reportLogin(
        providerInstance,
        body.providerToken,
        user.id,
        providerUser
      );
      return { user, orgId };
    }

    if (!(await this.canRegister(provider))) {
      throw new Error('Registration is disabled');
    }

    const create = await this._organizationService.createOrgAndUser(
      {
        company: body.company,
        email: providerUser.email,
        password: '',
        provider,
        providerId: providerUser.id,
        datafast_visitor_id: body.datafast_visitor_id,
      },
      ip,
      userAgent
    );

    this._track('register', providerUser.email, body.datafast_visitor_id).catch(
      (err) => {}
    );

    await NewsletterService.register(providerUser.email);

    try {
      if (providerInstance?.postRegistration) {
        await providerInstance.postRegistration(
          body.providerToken,
          create.id,
          create.apiKey
        );
      }
    } catch (err) {
      // Don't fail registration if postRegistration fails
    }

    return { user: create.users[0].user, orgId: undefined };
  }

  private async _track(
    name: string,
    email: string,
    datafast_visitor_id: string
  ) {
    if (email && datafast_visitor_id && process.env.DATAFAST_API_KEY) {
      try {
        await fetch('https://datafa.st/api/v1/goals', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.DATAFAST_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            datafast_visitor_id: datafast_visitor_id,
            name: name,
            metadata: {
              email,
            },
          }),
        });
      } catch (err) {}
    }
  }

  async forgot(email: string) {
    if (isSsoOnly()) {
      return false;
    }
    const user = await this._userService.getUserByEmail(email);
    if (!user || user.providerName !== Provider.LOCAL) {
      return false;
    }

    const resetValues = AuthChecker.signJWT({
      id: user.id,
      expires: dayjs().add(20, 'minutes').format('YYYY-MM-DD HH:mm:ss'),
    });

    await this._notificationService.sendEmail(
      user.email,
      'Reset your password',
      `You have requested to reset your passsord. <br />Click <a href="${process.env.FRONTEND_URL}/auth/forgot/${resetValues}">here</a> to reset your password<br />The link will expire in 20 minutes`
    );
  }

  forgotReturn(body: ForgotReturnPasswordDto) {
    if (isSsoOnly()) {
      return false;
    }
    const user = AuthChecker.verifyJWT(body.token) as {
      id: string;
      expires: string;
    };
    if (dayjs(user.expires).isBefore(dayjs())) {
      return false;
    }

    return this._userService.updatePassword(user.id, body.password);
  }

  async activate(code: string, tracking: string) {
    if (isSsoOnly()) {
      return false;
    }
    const user = AuthChecker.verifyJWT(code) as {
      id: string;
      activated: boolean;
      email: string;
    };
    if (user.id && !user.activated) {
      const getUserAgain = await this._userService.getUserByEmail(user.email);
      if (getUserAgain.activated) {
        return false;
      }
      await this._userService.activateUser(user.id);
      user.activated = true;
      this._track('register', user.email, tracking).catch((err) => {});
      await NewsletterService.register(user.email);
      return this.jwt(user as any);
    }

    return false;
  }

  async resendActivationEmail(email: string) {
    if (isSsoOnly()) {
      throw new Error(SSO_ONLY_ERROR);
    }
    const user = await this._userService.getUserByEmail(email);

    if (!user) {
      throw new Error('User not found');
    }

    if (user.activated) {
      throw new Error('Account is already activated');
    }

    const jwt = await this.jwt(user);

    await this._emailService.sendEmail(
      user.email,
      'Activate your account',
      `Click <a href="${process.env.FRONTEND_URL}/auth/activate/${jwt}">here</a> to activate your account`,
      'top'
    );

    return true;
  }

  oauthLink(provider: string, query?: any) {
    if (!isAllowedSsoProvider(provider)) {
      throw new BadRequestException(SSO_ONLY_ERROR);
    }
    const providerInstance = this._providerManager.getProvider(provider);
    return providerInstance.generateLink(query);
  }

  async checkExists(
    provider: string,
    code: string,
    redirectUri?: string,
    state?: string,
    stateCookie?: string
  ) {
    if (!isAllowedSsoProvider(provider)) {
      throw new BadRequestException(SSO_ONLY_ERROR);
    }
    // the mobile app passes redirect_uri and keeps no cookies, the web flow
    // never passes it, so the state nonce is only enforced for the web flow
    if (
      !process.env.NOT_SECURED &&
      !redirectUri &&
      (!state || state !== stateCookie)
    ) {
      throw new Error('Invalid state');
    }

    const providerInstance = this._providerManager.getProvider(provider);
    const token = await providerInstance.getToken(code, redirectUri);
    const user = await providerInstance.getUser(token);
    if (!user) {
      throw new Error('Invalid user');
    }
    const checkExists = await this._userService.getUserByProvider(
      user.id,
      provider as Provider
    );
    if (checkExists) {
      // The web sign-in path for a returning user ends here, never reaching
      // loginOrRegisterProvider, so the login hook has to fire here too.
      await this.assertMemberAccess(checkExists.id, user);
      const orgId = await this.reportLogin(
        providerInstance,
        token,
        checkExists.id,
        user
      );
      return { jwt: await this.jwt(checkExists), orgId };
    }

    return { token };
  }

  // Trovida: report the organisation for the store this sign-in is for, and
  // return it so the controller opens it (showorg). Best-effort: never fails
  // the login.
  //
  // I34 (2026-11-05): this used to report the user's first organisation on
  // every sign-in, so a merchant's second store, or a second person in the
  // same browser, got linked to another store's organisation and API key.
  private async reportLogin(
    providerInstance: any,
    providerToken: string,
    userId: string,
    providerUser?: ProviderUser | false
  ): Promise<string | undefined> {
    if (!providerInstance?.postLogin) {
      return undefined;
    }
    try {
      const org = await this.orgForSignIn(
        userId,
        providerUser || undefined
      );
      if (org) {
        await providerInstance.postLogin(providerToken, org.id, org.apiKey);
        return org.id;
      }
    } catch (err) {
      // Don't fail login if postLogin fails
    }
    return undefined;
  }

  /**
   * Which organisation a Trovida sign-in opens:
   *  - the store is linked: that organisation, if this user belongs to it;
   *    otherwise none (Trovida refuses a wrong link anyway);
   *  - the store has no organisation (null): a new one for this user, named
   *    after the store;
   *  - Trovida didn't say (undefined): none, so nothing is created or linked;
   *  - no store at all (an older Trovida): the user's first organisation, as
   *    before.
   */
  private async orgForSignIn(
    userId: string,
    providerUser?: ProviderUser
  ): Promise<{ id: string; apiKey: string | null } | null> {
    const orgs = await this._organizationService.getOrgsByUserId(userId);
    const active = (o: any) => o.users?.some((u: any) => !u.disabled);
    if (!providerUser?.storeId) {
      return (
        orgs.find((o: any) =>
          o.users?.some((u: any) => u.role === 'SUPERADMIN' && !u.disabled)
        ) ?? null
      );
    }
    if (providerUser.linkedOrgId) {
      return (
        orgs.find((o: any) => o.id === providerUser.linkedOrgId && active(o)) ??
        null
      );
    }
    if (providerUser.linkedOrgId === null) {
      return this._organizationService.createOrgForUser(
        userId,
        providerUser.storeName || 'My store'
      );
    }
    return null;
  }

  /**
   * Trovida: a suspended store owner's memberships are disabled
   * (PUT /public/v1/trovida/member-access). Refuse the sign-in up front
   * rather than issue a session the AuthMiddleware refuses on its first
   * request, which bounces the browser back to sign-in with no reason given:
   *  - a sign-in for a store whose organisation this user's membership is
   *    disabled in, or that is suspended;
   *  - any sign-in when every membership the user has is disabled.
   */
  private async assertMemberAccess(
    userId: string,
    providerUser?: ProviderUser | false
  ) {
    const orgs = await this._organizationService.getOrgsByUserId(userId);
    const enabled = (o: any) =>
      !o.trovidaSuspendedAt && o.users?.some((u: any) => !u.disabled);
    const linkedOrgId = providerUser ? providerUser.linkedOrgId : undefined;
    const linked = linkedOrgId
      ? orgs.find((o: any) => o.id === linkedOrgId)
      : undefined;
    if (
      (linked && !enabled(linked)) ||
      (orgs.length > 0 && !orgs.some(enabled))
    ) {
      throw new ForbiddenException(MEMBER_ACCESS_DISABLED_ERROR);
    }
  }

  private async jwt(user: User) {
    if (user.password) {
      delete user.password;
    }
    return AuthChecker.signJWT(user);
  }
}
