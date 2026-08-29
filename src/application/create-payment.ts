import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../domain/errors/app-error.js';
import { IdempotencyRecord } from '../domain/idempotency-record.js';
import { Payment } from '../domain/payment.js';
import { PaymentStatus } from '../domain/payment-status.js';
import { PaymentRepository } from './ports/payment-repository.js';

const createPaymentInputSchema = z
  .object({
    amountInCents: z
      .number()
      .int('amountInCents must be an integer')
      .positive('amountInCents must be greater than zero'),
    idempotencyKey: z.string().min(1, 'idempotencyKey is required'),
    requestHash: z.string().min(1, 'requestHash is required'),
  })
  .strict();

type CreatePaymentInput = z.infer<typeof createPaymentInputSchema>;
type CreatePaymentOutput = Payment;

class CreatePaymentUseCase {
  constructor(private readonly paymentRepository: PaymentRepository) {}

  async execute(input: unknown): Promise<CreatePaymentOutput> {
    const validation = createPaymentInputSchema.safeParse(input);

    if (!validation.success) {
      throw new AppError(
        'Invalid payment input',
        400,
        'VALIDATION_ERROR',
        validation.error.issues
      );
    }

    const now = new Date();

    const payment = new Payment(
      randomUUID(),
      validation.data.amountInCents,
      PaymentStatus.PENDING,
      now,
      now
    );

    const idempotencyRecord = new IdempotencyRecord(
      validation.data.idempotencyKey,
      payment.id,
      validation.data.requestHash,
      now
    );

    return this.paymentRepository.findOrCreateByIdempotencyKey(
      payment,
      idempotencyRecord
    );
  }
}

export {
  CreatePaymentUseCase,
  createPaymentInputSchema,
  type CreatePaymentInput,
  type CreatePaymentOutput,
};
