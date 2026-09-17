import type { APIGatewayProxyEventV2, Context } from 'aws-lambda';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const API_TOKEN = 'lambda-handler-test-token-with-at-least-32-characters';

function createEvent(method: string, path: string): APIGatewayProxyEventV2 {
  return {
    version: '2.0',
    routeKey: '$default',
    rawPath: path,
    rawQueryString: '',
    headers: { 'content-type': 'application/json' },
    requestContext: {
      accountId: '123456789012',
      apiId: 'test',
      domainName: 'test.lambda-url.us-east-1.on.aws',
      domainPrefix: 'test',
      http: {
        method,
        path,
        protocol: 'HTTP/1.1',
        sourceIp: '127.0.0.1',
        userAgent: 'lambda-handler-test',
      },
      requestId: 'test-request',
      routeKey: '$default',
      stage: '$default',
      time: '14/Sep/2026:00:00:00 +0000',
      timeEpoch: 1_789_344_000_000,
    },
    isBase64Encoded: false,
  };
}

function createContext(): Context {
  return {
    callbackWaitsForEmptyEventLoop: true,
    functionName: 'test',
    functionVersion: '$LATEST',
    invokedFunctionArn: 'arn:aws:lambda:us-east-1:123456789012:function:test',
    memoryLimitInMB: '512',
    awsRequestId: 'test-request',
    logGroupName: '/aws/lambda/test',
    logStreamName: 'test-stream',
    getRemainingTimeInMillis: () => 90_000,
    done: vi.fn(),
    fail: vi.fn(),
    succeed: vi.fn(),
  };
}

describe('Lambda Function URL handler', () => {
  let handler: typeof import('../../src/lambda.js').handler;

  beforeAll(async () => {
    vi.resetModules();
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('QUEUE_ENABLED', 'false');
    vi.stubEnv('API_TOKEN', API_TOKEN);
    vi.stubEnv('CREDENTIAL_ENCRYPTION_KEY', '');

    const apiClient = await import('../../src/integrations/syonet/api-client.js');
    vi.spyOn(apiClient, 'processLeadViaApi').mockResolvedValue({
      clientCreated: false,
      clientUpdated: false,
      clientId: 10,
      companyId: 25,
      dryRun: true,
      eventCreated: false,
      eventId: null,
      mapping: {
        contactForm: 'WHATSAPP',
        eventGroupId: 'OPORTUNIDADE',
        eventTypeId: 'NOVOS WEB',
        media: 'DUOTALK',
      },
    });
    ({ handler } = await import('../../src/lambda.js'));
  });

  afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('responde ao healthcheck pelo evento HTTP v2 da Lambda', async () => {
    const context = createContext();
    const response = await handler(createEvent('GET', '/health'), context);

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'UP' });
    expect(context.callbackWaitsForEmptyEventLoop).toBe(false);
  });

  it('preserva a autenticação Bearer das rotas protegidas', async () => {
    const response = await handler(createEvent('GET', '/queue/status'), createContext());
    expect(response.statusCode).toBe(401);
  });

  it('mantém a fila desativada em chamadas autenticadas', async () => {
    const event = createEvent('GET', '/queue/status');
    event.headers.authorization = `Bearer ${API_TOKEN}`;
    const response = await handler(event, createContext());

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      success: true,
      stats: { driver: 'disabled', total: 0 },
    });
  });

  it('decodifica o corpo Base64 e aguarda o resultado do processamento síncrono', async () => {
    const event = createEvent('POST', '/leads');
    event.headers.authorization = `Bearer ${API_TOKEN}`;
    event.isBase64Encoded = true;
    event.body = Buffer.from(
      JSON.stringify({
        credentials: { url: 'https://crm.example.com', username: 'test', password: 'test' },
        target: { companyId: 25 },
        dryRun: true,
        data: { nome: 'Teste Lambda', telefone: '5561999998888' },
      }),
    ).toString('base64');
    const response = await handler(event, createContext());

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      success: true,
      status: 'completed',
      result: { clientId: 10, dryRun: true },
    });
    expect(JSON.parse(response.body)).not.toHaveProperty('jobId');
  });

  it('não expõe o Swagger na Function URL', async () => {
    const response = await handler(createEvent('GET', '/docs'), createContext());
    expect(response.statusCode).toBe(404);
  });

  it('recusa a fila antes de inicializar um driver incompatível com Lambda', async () => {
    vi.resetModules();
    vi.stubEnv('QUEUE_ENABLED', 'true');
    vi.stubEnv('QUEUE_DRIVER', 'file');
    vi.stubEnv('CREDENTIAL_ENCRYPTION_KEY', Buffer.alloc(32, 1).toString('base64'));

    await expect(import('../../src/lambda.js')).rejects.toThrow(
      'AWS Lambda exige QUEUE_ENABLED=false',
    );
  });
});
