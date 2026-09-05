#!/usr/bin/env tsx
import { App } from 'aws-cdk-lib';
import { SecondBrainStack } from '../lib/second-brain-stack.js';

const app = new App();

new SecondBrainStack(app, 'SecondBrain', {
  // Single-user personal stack; pin the account/region from the CLI env.
  env: {
    ...(process.env.CDK_DEFAULT_ACCOUNT
      ? { account: process.env.CDK_DEFAULT_ACCOUNT }
      : {}),
    region: process.env.CDK_DEFAULT_REGION ?? 'us-east-1',
  },
  description: 'Second Brain: private vault bucket + ingest Lambda + REST API Gateway.',
});
