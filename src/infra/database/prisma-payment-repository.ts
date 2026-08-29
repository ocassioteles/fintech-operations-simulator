import { Prisma, PrismaClient } from '@prisma/client';
import { PaymentRepository } from '../../application/ports/payment-repository.js';
import { AppError } from '../../domain/errors/app-error.js';
import { IdempotencyRecord } from '../../domain/idempotency-record.js';
import { Payment } from '../../domain/payment.js';
import { PaymentStatus } from '../../domain/payment-status.js';

class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<Payment> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const existingRecord = await transaction.idempotencyRecord.findUnique({
          where: { idempotencyKey: idempotencyRecord.idempotencyKey },
          include: { payment: true },
        });

        if (existingRecord) {
          return this.toDomain(existingRecord.payment);
        }

        const persistedPayment = await transaction.payment.create({
          data: {
            id: payment.id,
            amountInCents: payment.amountInCents,
            status: payment.status,
          },
        });

        await transaction.idempotencyRecord.create({
          data: {
            idempotencyKey: idempotencyRecord.idempotencyKey,
            paymentId: persistedPayment.id,
            requestHash: idempotencyRecord.requestHash,
          },
        });

        return this.toDomain(persistedPayment);
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existingRecord = await this.prisma.idempotencyRecord.findUnique({
          where: { idempotencyKey: idempotencyRecord.idempotencyKey },
          include: { payment: true },
        });

        if (existingRecord) {
          return this.toDomain(existingRecord.payment);
        }
      }

      throw new AppError(
        'Unable to create payment',
        500,
        'PAYMENT_CREATION_FAILED'
      );
    }
  }

  private toDomain(payment: {
    id: string;
    amountInCents: number;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  }): Payment {
    return new Payment(
      payment.id,
      payment.amountInCents,
      payment.status as PaymentStatus,
      payment.createdAt,
      payment.updatedAt
    );
  }
}

export { PrismaPaymentRepository };
