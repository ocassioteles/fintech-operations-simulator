import { IdempotencyRecord } from '../../domain/idempotency-record.js';
import { Payment } from '../../domain/payment.js';

interface PaymentRepository {
  findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<Payment>;
}

export { type PaymentRepository };
