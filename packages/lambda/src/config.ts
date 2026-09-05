/**
 * Server configuration, resolved once at cold start. In production the secret
 * values come from SSM Parameter Store (AGENT.md §13); for local runs and tests
 * they come from the environment. Keeping this as a plain object passed into the
 * router (rather than reading `process.env` inside handlers) makes the router
 * trivially testable.
 */

export interface Config {
  /** Personal API key required in the `x-api-key` header (§6). */
  apiKey: string;
  /** S3 bucket holding the vault. Unused in Phase 0. */
  bucket: string;
  /** Anthropic API key for classification. Unused in Phase 0. */
  anthropicApiKey: string;
  /** Classification model id (§2). */
  classifyModel: string;
  /** Semantic-edge cosine threshold (§7); tunable. */
  semanticThreshold: number;
}

/** Load config from the environment. Throws if a required secret is absent. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const apiKey = env.API_KEY;
  if (!apiKey) throw new Error('Missing required environment variable: API_KEY');
  return {
    apiKey,
    bucket: env.BUCKET ?? '',
    anthropicApiKey: env.ANTHROPIC_API_KEY ?? '',
    classifyModel: env.CLASSIFY_MODEL ?? 'claude-haiku-4-5',
    semanticThreshold: env.SEMANTIC_THRESHOLD
      ? Number(env.SEMANTIC_THRESHOLD)
      : 0.75,
  };
}
