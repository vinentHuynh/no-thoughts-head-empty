/**
 * Secret resolution at cold start (AGENT.md §13): the Anthropic key and the
 * personal API key live in SSM Parameter Store as SecureStrings and are read
 * once when the container starts.
 *
 * Resolution order per value: a direct env var (used by local dev and tests)
 * wins; otherwise the corresponding `*_PARAM` env var names an SSM parameter to
 * fetch. Because tests always provide the direct value, the SSM branch — and its
 * dynamic `@aws-sdk/client-ssm` import — never runs under test.
 */

import { loadConfig, type Config } from './config.js';

async function getSsmParameter(name: string): Promise<string> {
  // Dynamic import keeps the AWS SDK out of the test/local path entirely.
  const { SSMClient, GetParameterCommand } = await import('@aws-sdk/client-ssm');
  const client = new SSMClient({});
  const out = await client.send(
    new GetParameterCommand({ Name: name, WithDecryption: true }),
  );
  const value = out.Parameter?.Value;
  if (!value) throw new Error(`SSM parameter has no value: ${name}`);
  return value;
}

/**
 * Resolve full config, fetching secrets from SSM only when they are not already
 * present as direct env vars.
 */
export async function resolveConfig(
  env: NodeJS.ProcessEnv = process.env,
): Promise<Config> {
  const resolved = { ...env };

  if (!resolved.API_KEY && resolved.API_KEY_PARAM) {
    resolved.API_KEY = await getSsmParameter(resolved.API_KEY_PARAM);
  }
  if (!resolved.ANTHROPIC_API_KEY && resolved.ANTHROPIC_API_KEY_PARAM) {
    resolved.ANTHROPIC_API_KEY = await getSsmParameter(
      resolved.ANTHROPIC_API_KEY_PARAM,
    );
  }

  return loadConfig(resolved);
}
