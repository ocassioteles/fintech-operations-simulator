import { describe, it, expect, beforeEach } from 'node:test';
import { randomUUID } from 'node:crypto';
import { AppError } from '../domain/errors/app-error.js';
import { Payment } from '../domain/payment.js';
import { PaymentStatus } from '../domain/payment-status.js';
import { PaymentRepository } from './ports/payment-repository.js';
import { CreatePaymentUseCase } from './create-payment.js';
import { IdempotencyRecord } from '../domain/idempotency-record.js';

class MockPaymentRepository implements PaymentRepository {
  private payments = new Map<string, Payment>();
  private idempotency = new Map<string, string>();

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
      requestHash: 'hash-1',
    };

    const payment = await useCase.execute(input);

    expect(payment.amountInCents).toBe(100);
    expect(payment.status).toBe(PaymentStatus.PENDING);
  });

  it('should return the same payment record for repeated requests with same idempotency key', async () => {
    const input = {
      amountInCents: 100,
      idempotencyKey: 'key-1',
      requestHash: 'hash-1',
    };

    const payment1 = await useCase.execute(input);
    const payment2 = await useCase.execute(input);

    expect(payment1.id).toBe(payment2.id);
  });

  it('should trigger a validation error for invalid input', async () => {
    const input = {
      amountInCents: -100, // Invalid
      idempotencyKey: '', // Invalid
      requestHash: 'hash-1',
    };

    try {
      await useCase.execute(input);
      throw new Error('Should have thrown');
    } catch (error) {
      expect(error instanceof AppError).toBe(true);
      expect((error as AppError).statusCode).toBe(400);
    }
  });

  it('should handle concurrent requests for same idempotency key', async () => {
    const input = {
      amountInCents: 100,
      idempotencyKey: 'concurrent-key',
      requestHash: 'hash-1',
    };

    const [payment1, payment2] = await Promise.all([
      useCase.execute(input),
      useCase.execute(input),
    ]);

    expect(payment1.id).toBe(payment2.id);
  });
});
