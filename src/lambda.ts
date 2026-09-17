import awsLambdaFastify from '@fastify/aws-lambda';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { env } from './config/env.js';

if (env.QUEUE_ENABLED) {
  throw new Error('AWS Lambda exige QUEUE_ENABLED=false');
}

const { buildApp } = await import('./app.js');
const app = buildApp({
  exposeDocumentation: false,
  startWorker: false,
});

export const handler = awsLambdaFastify<APIGatewayProxyEventV2>(app, {
  callbackWaitsForEmptyEventLoop: false,
});

await app.ready();
