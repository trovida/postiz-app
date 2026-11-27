// @sentry/profiling-node loads a native binary built per Node ABI, which is
// missing on newer Node versions; tests never profile.
module.exports = { nodeProfilingIntegration: () => ({ name: 'ProfilingIntegration' }) };
