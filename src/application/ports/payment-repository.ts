import { IdempotencyRecord } from '../../domain/idempotency-record.js';
import { Payment } from '../../domain/payment.js';

interface PaymentRepository {
  findById(id: string): Promise<Payment | null>;

  findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<Payment>;

  update(payment: Payment): Promise<Payment>;
}

export { type PaymentRepository };
