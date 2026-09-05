import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as apigateway from 'aws-cdk-lib/aws-apigateway';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as budgets from 'aws-cdk-lib/aws-budgets';
import type { Construct } from 'constructs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LAMBDA_ENTRY = path.join(__dirname, '../../packages/lambda/src/handler.ts');

/**
 * SSM SecureString parameter names holding the two secrets (§13). Create them
 * out-of-band once:
 *   aws ssm put-parameter --type SecureString --name /second-brain/api-key --value ...
 *   aws ssm put-parameter --type SecureString --name /second-brain/anthropic-api-key --value ...
 */
const API_KEY_PARAM = '/second-brain/api-key';
const ANTHROPIC_API_KEY_PARAM = '/second-brain/anthropic-api-key';

/** Bedrock model id for Titan Text Embeddings v2 (§2). */
const TITAN_EMBED_MODEL = 'amazon.titan-embed-text-v2:0';

export class SecondBrainStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // --- Vault bucket (§4, §13) ------------------------------------------
    const bucket = new s3.Bucket(this, 'VaultBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      versioned: true,
      lifecycleRules: [
        {
          // Cheap undo for a personal vault; expire old versions after 90 days.
          noncurrentVersionExpiration: Duration.days(90),
        },
      ],
      // Never auto-delete the source of truth.
      removalPolicy: RemovalPolicy.RETAIN,
    });

    // --- Ingest / API Lambda (§6, §13) -----------------------------------
    const fn = new NodejsFunction(this, 'ApiFn', {
      entry: LAMBDA_ENTRY,
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_20_X,
      memorySize: 512,
      timeout: Duration.seconds(30),
      logRetention: logs.RetentionDays.ONE_MONTH,
      bundling: {
        format: OutputFormat.ESM,
        target: 'node20',
        // The AWS SDK v3 is provided by the Node 20 runtime.
        externalModules: ['@aws-sdk/*'],
      },
      environment: {
        BUCKET: bucket.bucketName,
        API_KEY_PARAM,
        ANTHROPIC_API_KEY_PARAM,
        CLASSIFY_MODEL: 'claude-haiku-4-5',
        SEMANTIC_THRESHOLD: '0.75',
        TITAN_EMBED_MODEL,
      },
    });

    // One writer to S3: the Lambda (§1.4). Scoped to this bucket only.
    bucket.grantReadWrite(fn);

    // Read the two SecureString secrets at cold start.
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: [
          this.formatArn({
            service: 'ssm',
            resource: 'parameter',
            resourceName: API_KEY_PARAM.replace(/^\//, ''),
          }),
          this.formatArn({
            service: 'ssm',
            resource: 'parameter',
            resourceName: ANTHROPIC_API_KEY_PARAM.replace(/^\//, ''),
          }),
        ],
      }),
    );

    // Embeddings only — Titan embed model (§13 IAM scoping).
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          this.formatArn({
            service: 'bedrock',
            resource: 'foundation-model',
            resourceName: TITAN_EMBED_MODEL,
            account: '',
          }),
        ],
      }),
    );

    // --- REST API Gateway (§6, §13) --------------------------------------
    // A REST API with a {proxy+} catch-all: every path/method reaches the
    // Lambda, which does its own routing and in-code x-api-key auth. API
    // Gateway's native API-key/usage-plan feature is intentionally not used, so
    // the personal key flows through to the handler unchanged.
    const api = new apigateway.LambdaRestApi(this, 'Api', {
      handler: fn,
      restApiName: 'second-brain',
      proxy: true,
      // Auth is in-code; do not require IAM or an API Gateway API key.
      defaultMethodOptions: { authorizationType: apigateway.AuthorizationType.NONE },
      deployOptions: {
        stageName: 'prod',
        // Light throttling as cost insurance for a single user (§13 budget).
        throttlingRateLimit: 20,
        throttlingBurstLimit: 40,
      },
    });

    // --- Budget alarm at $5/month (§13) ----------------------------------
    new budgets.CfnBudget(this, 'MonthlyBudget', {
      budget: {
        budgetName: 'second-brain-monthly',
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: 5, unit: 'USD' },
      },
    });

    new CfnOutput(this, 'ApiUrl', { value: api.url });
    new CfnOutput(this, 'BucketName', { value: bucket.bucketName });
  }
}
