/* Backend (NestJS) jest config: backend, orchestrator and shared-library specs.
 * Run: pnpm run test:backend   (or: npx jest --config apps/backend/jest.config.ts)
 * Separate from the frontend (jsdom) config; works on Node 25+. */
import type { Config } from 'jest';

const config: Config = {
  displayName: 'backend',
  rootDir: '../..',
  testEnvironment: '<rootDir>/apps/backend/test/jest-environment-node-fixed.js',
  testMatch: [
    '<rootDir>/apps/backend/src/**/*.spec.ts',
    '<rootDir>/apps/orchestrator/src/**/*.spec.ts',
    '<rootDir>/libraries/nestjs-libraries/src/**/*.spec.ts',
  ],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      {
        tsconfig: {
          isolatedModules: true,
          esModuleInterop: true,
          allowSyntheticDefaultImports: true,
          emitDecoratorMetadata: true,
          experimentalDecorators: true,
          module: 'commonjs',
          moduleResolution: 'node',
          target: 'es2021',
          skipLibCheck: true,
        },
        diagnostics: false,
      },
    ],
  },
  moduleNameMapper: {
    '^@gitroom/backend/(.*)$': '<rootDir>/apps/backend/src/$1',
    '^@gitroom/orchestrator/(.*)$': '<rootDir>/apps/orchestrator/src/$1',
    '^@gitroom/helpers/(.*)$': '<rootDir>/libraries/helpers/src/$1',
    '^@gitroom/nestjs-libraries/(.*)$': '<rootDir>/libraries/nestjs-libraries/src/$1',
    '^@gitroom/react/(.*)$': '<rootDir>/libraries/react-shared-libraries/src/$1',
    '^@gitroom/plugins/(.*)$': '<rootDir>/libraries/plugins/src/$1',
    '^file-type$': '<rootDir>/apps/backend/test/file-type.stub.js',
    '^@sentry/profiling-node$': '<rootDir>/apps/backend/test/sentry-profiling.stub.js',
  },
  modulePathIgnorePatterns: ['<rootDir>/dist/', '<rootDir>/.nx/'],
  clearMocks: true,
};

export default config;
