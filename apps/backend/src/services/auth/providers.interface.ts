import { Injectable } from '@nestjs/common';

export interface ProviderUser {
  email: string;
  id: string;
  // Trovida SSO only: the store this sign-in is for, and the organisation the
  // store is already linked to (null: none; undefined: Trovida didn't say).
  storeId?: string;
  storeName?: string;
  linkedOrgId?: string | null;
}

export abstract class AuthProviderAbstract {
  abstract generateLink(query?: any): Promise<string> | string;
  abstract getToken(code: string, redirectUri?: string): Promise<string>;
  abstract getUser(
    providerToken: string
  ): Promise<ProviderUser> | false;
  async postRegistration(
    providerToken: string,
    orgId: string,
    apiKey?: string
  ): Promise<void> {}
  // Trovida: runs when an EXISTING user signs in through the provider (the
  // registration hook above only runs when the org is first created).
  async postLogin(
    providerToken: string,
    orgId: string,
    apiKey?: string
  ): Promise<void> {}
}

export interface AuthProviderParams {
  provider: string;
}

export function AuthProvider(params: AuthProviderParams) {
  return function (target: any) {
    Injectable()(target);

    const existingMetadata =
      Reflect.getMetadata('auth-provider', AuthProviderAbstract) || [];

    existingMetadata.push({ target, provider: params.provider });

    Reflect.defineMetadata(
      'auth-provider',
      existingMetadata,
      AuthProviderAbstract
    );
  };
}
