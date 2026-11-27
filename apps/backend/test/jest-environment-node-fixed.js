/**
 * Node test environment that works on Node 25+.
 *
 * Node 25 ships experimental localStorage/sessionStorage globals that throw
 * when read without --localstorage-file, and jest-environment-node reads every
 * global while it builds the test context. Swap them for an inert stub before
 * jest-environment-node loads. (Same workaround as Trovida's
 * jest-environment-node-fixed.js.)
 */
const inertStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
  key: () => null,
  length: 0,
};

for (const key of ['localStorage', 'sessionStorage']) {
  if (Object.getOwnPropertyDescriptor(globalThis, key)) {
    Object.defineProperty(globalThis, key, {
      value: inertStorage,
      writable: true,
      configurable: true,
    });
  }
}

const NodeEnvironment = require('jest-environment-node').default;

class NodeEnvironmentFixed extends NodeEnvironment {
  constructor(config, context) {
    super(config, context);
    this.global.localStorage = inertStorage;
    this.global.sessionStorage = inertStorage;
  }
}

module.exports = NodeEnvironmentFixed;
module.exports.default = NodeEnvironmentFixed;
