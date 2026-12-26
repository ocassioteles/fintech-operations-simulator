import { IdempotencyRecord } from '../../domain/idempotency-record.js';
import { Payment } from '../../domain/payment.js';
import type { PaymentStatus } from '../../domain/payment-status.js';

export type PaymentCreation = { kind: 'created' | 'replayed'; payment: Payment };
export type PaymentCreationResult = PaymentCreation | { kind: 'conflict' };

interface PaymentRepository {
  findById(id: string): Promise<Payment | null>;

  findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<PaymentCreationResult>;

  updateStatus(payment: Payment, expectedStatus: PaymentStatus): Promise<Payment | null>;
}

export { type PaymentRepository };
