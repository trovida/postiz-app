// Everything MCP needs is mocked: the test only drives the auth step of each
// MCP entry point (Mastra, the MCP SDK and storage never load).
const startHTTP = jest.fn().mockResolvedValue(undefined);
const startSSE = jest.fn().mockResolvedValue(undefined);
jest.mock('@mastra/mcp', () => ({
  MCPServer: jest.fn().mockImplementation(() => ({ startHTTP, startSSE })),
}));
jest.mock('@gitroom/nestjs-libraries/chat/mastra.service', () => ({ MastraService: class {} }));
jest.mock('@gitroom/nestjs-libraries/chat/load.tools.service', () => ({ LoadToolsService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/organizations/organization.service', () => ({ OrganizationService: class {} }));
jest.mock('@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service', () => ({ OAuthService: class {} }));
jest.mock('@gitroom/nestjs-libraries/chat/oauth-middleware', () => ({
  createOAuthMiddleware: jest.fn((config: any) => config),
}));
jest.mock('@gitroom/nestjs-libraries/chat/async.storage', () => ({
  runWithContext: jest.fn((_ctx: any, fn: () => any) => fn()),
}));
jest.mock('@gitroom/nestjs-libraries/chat/ui/upload.widget', () => ({ UPLOAD_WIDGET_URI: 'ui://upload', uploadWidgetHtml: () => '' }));
jest.mock('@gitroom/nestjs-libraries/chat/ui/clipping.widget', () => ({ CLIPPING_WIDGET_URI: 'ui://clip', clippingWidgetHtml: () => '' }));
jest.mock('@gitroom/nestjs-libraries/upload/upload.factory', () => ({
  UploadFactory: { createStorage: () => ({ publicUrl: () => 'https://cdn.example.test/' }), clippingEnabled: () => false },
}));

import { startMcp } from './start.mcp';
import { MastraService } from '@gitroom/nestjs-libraries/chat/mastra.service';
import { LoadToolsService } from '@gitroom/nestjs-libraries/chat/load.tools.service';
import { OrganizationService } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.service';
import { OAuthService } from '@gitroom/nestjs-libraries/database/prisma/oauth/oauth.service';

// Trovida: while a store owner is suspended in Trovida
// (Organization.trovidaSuspendedAt), the organisation's API key and its
// OAuth apps must not reach MCP either: every MCP tool can create posts.
describe('MCP — Trovida-suspended organisation', () => {
  const orgs: Record<string, any> = {
    'key-ok': { id: 'org-ok', trovidaSuspendedAt: null },
    'key-suspended': { id: 'org-suspended', trovidaSuspendedAt: new Date() },
  };
  const oauthOrgs: Record<string, any> = {
    pos_ok: { organization: orgs['key-ok'] },
    pos_suspended: { organization: orgs['key-suspended'] },
  };
  const routes = new Map<string, (...args: any[]) => any>();
  const services = new Map<any, any>([
    [MastraService, { mastra: async () => ({ getAgent: () => ({ listTools: async () => ({}) }) }) }],
    [LoadToolsService, { loadTools: async () => ({}) }],
    [OrganizationService, { getOrgByApiKey: async (k: string) => orgs[k] ?? null }],
    [OAuthService, { getOrgByOAuthToken: async (t: string) => oauthOrgs[t] ?? null }],
  ]);
  const app = {
    get: (type: any) => services.get(type),
    use: (paths: string | string[], handler: any) => {
      for (const p of [paths].flat()) routes.set(p, handler);
    },
  };
  const OLD_URL = process.env.NEXT_PUBLIC_BACKEND_URL;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_BACKEND_URL = 'https://api.example.test';
    await startMcp(app as any);
  });
  afterAll(() => {
    if (OLD_URL === undefined) delete process.env.NEXT_PUBLIC_BACKEND_URL;
    else process.env.NEXT_PUBLIC_BACKEND_URL = OLD_URL;
  });
  beforeEach(() => jest.clearAllMocks());

  const response = () => {
    const res: any = {};
    res.setHeader = jest.fn();
    res.status = jest.fn(() => res);
    res.send = jest.fn(() => res);
    res.json = jest.fn(() => res);
    res.sendStatus = jest.fn();
    return res;
  };
  const request = (extra: any) => ({
    method: 'POST',
    path: '/',
    headers: {},
    rawHeaders: [],
    params: {},
    originalUrl: '/mcp',
    ...extra,
  });

  it.each([
    ['/mcp/:id', 'key-suspended'],
    ['/sse/:id', 'key-suspended'],
    ['/message/:id', 'key-suspended'],
  ])('%s refuses a suspended organisation\'s key (403)', async (route, key) => {
    const res = response();
    await routes.get(route)!(request({ params: { id: key }, originalUrl: `/x/${key}` }), res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(startHTTP).not.toHaveBeenCalled();
    expect(startSSE).not.toHaveBeenCalled();
  });

  it('/mcp/:id still serves another organisation', async () => {
    const res = response();
    await routes.get('/mcp/:id')!(request({ params: { id: 'key-ok' } }), res);
    expect(res.status).not.toHaveBeenCalled();
    expect(startHTTP).toHaveBeenCalledTimes(1);
  });

  it.each(['Bearer key-suspended', 'Bearer pos_suspended'])(
    '/mcp refuses %s of a suspended organisation (401)',
    async (authorization) => {
      const res = response();
      await routes.get('/mcp')!(request({ headers: { authorization } }), res, jest.fn());
      expect(res.status).toHaveBeenCalledWith(401);
      expect(startHTTP).not.toHaveBeenCalled();
    }
  );

  it.each(['Bearer key-ok', 'Bearer pos_ok'])('/mcp still serves %s', async (authorization) => {
    const res = response();
    await routes.get('/mcp')!(request({ headers: { authorization } }), res, jest.fn());
    expect(startHTTP).toHaveBeenCalledTimes(1);
  });
});
