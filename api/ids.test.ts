import { describe, expect, it } from 'vitest';
import review from './review/[id].ts';
import transaction from './transactions/[id].ts';

type Payload = { status: number; body: Record<string, unknown> };

function call(handler: (req: never, res: never) => Promise<void>, input: { method: string; url: string }): Promise<Payload> {
  const req = { method: input.method, url: input.url, headers: {}, body: {} };
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      setHeader() {},
      end(text: string) {
        resolve({ status: res.statusCode, body: text ? JSON.parse(text) as Record<string, unknown> : {} });
      },
    };
    handler(req as never, res as never).catch(reject);
  });
}

describe('id routes', () => {
  it('returns 404 when the transaction id is not a uuid', async () => {
    const result = await call(transaction as never, { method: 'PATCH', url: '/api/transactions/not-a-uuid' });
    expect(result.status).toBe(404);
  });

  it('returns 404 when the review id is not a uuid', async () => {
    const result = await call(review as never, { method: 'POST', url: '/api/review/1234' });
    expect(result.status).toBe(404);
  });
});
