import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { AppError } from '../domain/errors/app-error.js';
import { Payment } from '../domain/payment.js';
import { PaymentStatus } from '../domain/payment-status.js';
import { PaymentRepository } from './ports/payment-repository.js';
import { CreatePaymentUseCase } from './create-payment.js';
import { IdempotencyRecord } from '../domain/idempotency-record.js';

class MockPaymentRepository implements PaymentRepository {
  private payments = new Map<string, Payment>();
  private idempotency = new Map<string, string>();

  async findById(id: string): Promise<Payment | null> {
    return this.payments.get(id) ?? null;
  }

  async findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<Payment> {
    if (this.idempotency.has(idempotencyRecord.idempotencyKey)) {
      const existingPaymentId = this.idempotency.get(idempotencyRecord.idempotencyKey)!;
      return this.payments.get(existingPaymentId)!;
    }

    this.idempotency.set(idempotencyRecord.idempotencyKey, payment.id);
    this.payments.set(payment.id, payment);
    return payment;
  }

  async update(payment: Payment): Promise<Payment> {
    this.payments.set(payment.id, payment);
    return payment;
  }
}

describe('CreatePaymentUseCase', () => {
  let repository: MockPaymentRepository;
  let useCase: CreatePaymentUseCase;

  beforeEach(() => {
    repository = new MockPaymentRepository();
    useCase = new CreatePaymentUseCase(repository);
  });

  it('should successfully create a payment with a new idempotency key', async () => {
    const input = {
      amountInCents: 100,
      idempotencyKey: 'key-1',
    };

    const payment = await useCase.execute(input);

    assert.equal(payment.amountInCents, 100);
    assert.equal(payment.status, PaymentStatus.PENDING);
  });

  it('should return the same payment record for repeated requests with same idempotency key', async () => {
    const input = {
      amountInCents: 100,
      idempotencyKey: 'key-1',
    };

    const payment1 = await useCase.execute(input);
    const payment2 = await useCase.execute(input);

    assert.equal(payment1.id, payment2.id);
  });

  it('should trigger a validation error for invalid input', async () => {
    const input = {
      amountInCents: -100, // Invalid
      idempotencyKey: '', // Invalid
    };

    try {
      await useCase.execute(input);
      throw new Error('Should have thrown');
    } catch (error) {
      assert.ok(error instanceof AppError);
      assert.equal((error as AppError).statusCode, 400);
    }
  });

  it('should handle concurrent requests for same idempotency key', async () => {
    const input = {
      amountInCents: 100,
      idempotencyKey: 'concurrent-key',
    };

    const [payment1, payment2] = await Promise.all([
      useCase.execute(input),
      useCase.execute(input),
    ]);

    assert.equal(payment1.id, payment2.id);
  });
});
