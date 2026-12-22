import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import type { PaymentResponse } from '../schemas/payment.schema.js';
import { app } from '../app.js';
import { prisma } from '../../infra/database/prisma.js';
import { PaymentWorker } from '../../application/workers/payment-worker.js';
import { WebhookService } from '../../application/services/webhook-service.js';
import { PaymentStatus } from '../../domain/payment-status.js';
import { PrismaPaymentRepository } from '../../infra/database/prisma-payment-repository.js';
import { eventBus } from '../../infra/events/event-bus.js';

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

async function poll<T>(
  getValue: () => Promise<T>,
  matches: (value: T) => boolean,
  timeoutMs = 2_000
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await getValue();

  while (!matches(value) && Date.now() < deadline) {
    await delay(20);
    value = await getValue();
  }

  assert.ok(matches(value), 'Timed out waiting for asynchronous processing');
  return value;
}

describe('Payment routes', () => {
  let server: Server;
  let baseUrl: string;
  let createdPaymentId: string | undefined;
  const additionalPaymentIds: string[] = [];
  const idempotencyKey = randomUUID();
  const gzipKey = randomUUID();
  const paymentWorker = new PaymentWorker(
    new PrismaPaymentRepository(prisma),
    eventBus
  );
  const webhookService = new WebhookService(eventBus);

  before(async () => {
    paymentWorker.start();
    webhookService.start();

    await new Promise<void>((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', (error?: Error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    if (createdPaymentId) {
      await prisma.idempotencyRecord.delete({
        where: { idempotencyKey },
      });
      await prisma.payment.delete({
        where: { id: createdPaymentId },
      });
    }

    await prisma.idempotencyRecord.deleteMany({ where: { idempotencyKey: gzipKey } });
    if (additionalPaymentIds.length > 0) {
      await prisma.payment.deleteMany({
        where: { id: { in: additionalPaymentIds } },
      });
    }

    paymentWorker.stop();
    webhookService.stop();

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await prisma.$disconnect();
  });

  it('creates a payment', async () => {
    const response = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({ amountInCents: 1500 }),
    });

    assert.equal(response.status, 201);

    const payment = (await response.json()) as {
      id: string;
      amountInCents: number;
      status: string;
      createdAt: string;
      updatedAt: string;
    };

    createdPaymentId = payment.id;
    assert.equal(payment.amountInCents, 1500);
    assert.equal(payment.status, 'PENDING');
    assert.ok(Number.isFinite(Date.parse(payment.createdAt)));
    assert.ok(Number.isFinite(Date.parse(payment.updatedAt)));
  });

  it('returns a validation error for an invalid body', async () => {
    const response = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-idempotency-key': randomUUID(),
      },
      body: JSON.stringify({ amountInCents: -1 }),
    });

    assert.equal(response.status, 400);

    const body = (await response.json()) as {
      error: { code: string };
    };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('retrieves an existing payment', async () => {
    assert.ok(createdPaymentId);

    const response = await fetch(`${baseUrl}/payments/${createdPaymentId}`);

    assert.equal(response.status, 200);

    const payment = (await response.json()) as {
      id: string;
      amountInCents: number;
      status: string;
    };
    assert.equal(payment.id, createdPaymentId);
    assert.equal(payment.amountInCents, 1500);
    assert.ok(Object.values(PaymentStatus).includes(payment.status as PaymentStatus));
  });

  it('returns not found for an unknown payment', async () => {
    const response = await fetch(`${baseUrl}/payments/${randomUUID()}`);

    assert.equal(response.status, 404);

    const body = (await response.json()) as {
      error: { code: string };
    };
    assert.equal(body.error.code, 'PAYMENT_NOT_FOUND');
  });

  it('updates a payment through a valid status transition', async () => {
    const paymentId = randomUUID();
    additionalPaymentIds.push(paymentId);
    await prisma.payment.create({
      data: {
        id: paymentId,
        amountInCents: 1500,
        status: PaymentStatus.PENDING,
      },
    });

    const response = await fetch(
      `${baseUrl}/payments/${paymentId}/status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'PROCESSING' }),
      }
    );

    assert.equal(response.status, 200);

    const payment = (await response.json()) as { status: string };
    assert.equal(payment.status, 'PROCESSING');
  });

  it('rejects an invalid status transition', async () => {
    const paymentId = randomUUID();
    additionalPaymentIds.push(paymentId);
    await prisma.payment.create({
      data: {
        id: paymentId,
        amountInCents: 1500,
        status: PaymentStatus.PENDING,
      },
    });

    const response = await fetch(
      `${baseUrl}/payments/${paymentId}/status`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'SUCCEEDED' }),
      }
    );

    assert.equal(response.status, 400);

    const body = (await response.json()) as {
      error: { code: string };
    };
    assert.equal(body.error.code, 'INVALID_STATUS_TRANSITION');
  });

  async function assertSimulatedSuccess(id: string, amountInCents: number): Promise<void> {
    const payment = await poll(
      async () => {
        const response = await fetch(`${baseUrl}/payments/${id}`);
        assert.equal(response.status, 200);
        return (await response.json()) as PaymentResponse;
      },
      ({ status }) => status === PaymentStatus.SUCCEEDED || status === PaymentStatus.FAILED
    );

    assert.equal(payment.status, PaymentStatus.SUCCEEDED);
    assert.equal(payment.id, id);
    assert.equal(payment.amountInCents, amountInCents);
    const stored = await prisma.payment.findUnique({
      where: { id },
      select: { id: true, amountInCents: true, status: true },
    });
    assert.deepEqual(stored, { id, amountInCents, status: PaymentStatus.SUCCEEDED });

    await poll(
      async () => webhookService.wasDelivered(id, PaymentStatus.SUCCEEDED),
      (wasDelivered) => wasDelivered
    );
  }

  it('persists simulated SUCCEEDED and records the in-memory webhook', async () => {
    assert.ok(createdPaymentId);
    await assertSimulatedSuccess(createdPaymentId, 1500);
  });

  it('creates and processes a payment from gzip-compressed JSON', async () => {
    const response = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'content-encoding': 'gzip',
        'x-idempotency-key': gzipKey,
      },
      body: new Uint8Array(gzipSync(JSON.stringify({ amountInCents: 2350 }))),
    });

    assert.equal(response.status, 201);
    const payment = (await response.json()) as PaymentResponse;
    additionalPaymentIds.push(payment.id);
    assert.equal(payment.status, PaymentStatus.PENDING);
    assert.equal(payment.amountInCents, 2350);
    await assertSimulatedSuccess(payment.id, 2350);
  });

  it('rejects an unknown field without creating a payment', async () => {
    const key = randomUUID();
    const beforeCount = await prisma.payment.count();
    const response = await fetch(`${baseUrl}/payments`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-idempotency-key': key,
      },
      body: JSON.stringify({ amountInCents: 1500, unexpected: true }),
    });

    assert.equal(response.status, 400);
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(await prisma.payment.count(), beforeCount);
    assert.equal(await prisma.idempotencyRecord.findUnique({ where: { idempotencyKey: key } }), null);
  });
});
