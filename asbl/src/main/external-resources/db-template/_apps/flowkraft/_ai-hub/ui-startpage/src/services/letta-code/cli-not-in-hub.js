// The AI Hub reaches Letta Code over its app server (backend "remote"); it never runs the Letta Code CLI. The agent SDK still
// looks the CLI up with require.resolve("@letta-ai/letta-code"), which would make the build process that package's 24 MB letta.js
// (next.config.ts points the bare name here). The package's small client, @letta-ai/letta-code/app-server-client, stays real.
module.exports = {};
