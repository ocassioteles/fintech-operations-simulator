import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { IdempotencyRecord } from '../domain/idempotency-record.js';
import { AppError } from '../domain/errors/app-error.js';
import { Payment } from '../domain/payment.js';
import { PaymentStatus } from '../domain/payment-status.js';
import type { PaymentCreation, PaymentRepository } from './ports/payment-repository.js';
import type { PaymentIdentity } from './ports/payment-authenticator.js';
import { requirePaymentRole } from './payment-authorization.js';
import { validationError } from './validation-error.js';

const createPaymentInputSchema = z
  .object({
    amountInCents: z
      .number()
      .int('amountInCents must be an integer')
      .min(1)
      .max(2_147_483_647),
    idempotencyKey: z.string().min(1).max(128).regex(/^[A-Za-z0-9._-]+$/),
  })
  .strict();

type CreatePaymentInput = z.infer<typeof createPaymentInputSchema>;
type CreatePaymentOutput = PaymentCreation;

class CreatePaymentUseCase {
  constructor(private readonly paymentRepository: PaymentRepository) {}

  async execute(input: unknown, identity: PaymentIdentity): Promise<CreatePaymentOutput> {
    requirePaymentRole(identity, 'client');
    const validation = createPaymentInputSchema.safeParse(input);

    if (!validation.success) {
      throw validationError(validation.error);
    }

    const now = new Date();
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({ amountInCents: validation.data.amountInCents })
      )
      .digest('hex');

    const payment = new Payment(
      randomUUID(),
      validation.data.amountInCents,
      PaymentStatus.PENDING,
      now,
      now,
      identity.id
    );

    const idempotencyRecord = new IdempotencyRecord(
      validation.data.idempotencyKey,
      payment.id,
      requestHash,
      now
    );

    const persisted = await this.paymentRepository.findOrCreateByIdempotencyKey(
      payment,
      idempotencyRecord
    );
    if (persisted.kind === 'conflict' || persisted.payment.ownerId !== identity.id) {
      throw new AppError('Idempotency key is unavailable', 409, 'IDEMPOTENCY_KEY_CONFLICT');
    }

    return persisted;
  }
}

export {
  CreatePaymentUseCase,
  createPaymentInputSchema,
  type CreatePaymentInput,
  type CreatePaymentOutput,
};
