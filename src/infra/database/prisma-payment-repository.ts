import { Prisma, PrismaClient } from '@prisma/client';
import { PaymentPersistenceError } from '../../application/ports/payment-persistence-error.js';
import type { PaymentCreationResult, PaymentRepository } from '../../application/ports/payment-repository.js';
import { IdempotencyRecord } from '../../domain/idempotency-record.js';
import { Payment } from '../../domain/payment.js';
import { PaymentStatus } from '../../domain/payment-status.js';

const unavailableCodes = new Set(['P1001', 'P1002', 'P1008', 'P2024', 'P2034']);
const creationOperation = 'payment.create';
const reservedLegacyScope = '';

function persistenceError(
  operation: PaymentPersistenceError['operation'],
  cause: unknown
): PaymentPersistenceError {
  const code = cause instanceof Prisma.PrismaClientKnownRequestError ? cause.code
    : cause instanceof Prisma.PrismaClientInitializationError ? cause.errorCode
    : undefined;
  return new PaymentPersistenceError(operation, code !== undefined && unavailableCodes.has(code), cause);
}

class PrismaPaymentRepository implements PaymentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<Payment | null> {
    try {
      const payment = await this.prisma.payment.findUnique({ where: { id } });
      return payment ? this.toDomain(payment) : null;
    } catch (cause) {
      throw persistenceError('find', cause);
    }
  }

  async findOrCreateByIdempotencyKey(
    payment: Payment,
    idempotencyRecord: IdempotencyRecord
  ): Promise<PaymentCreationResult> {
    const { ownerId } = payment;
    if (ownerId === null) {
      throw persistenceError('create', new Error('Payment creation requires an owner'));
    }
    const ownerScope = `client:${ownerId}`;
    try {
      const existing = await this.findExistingCreation(ownerId, ownerScope, idempotencyRecord);
      if (existing) return existing;

      // Start the write transaction with an INSERT to avoid upgrading a SQLite read lock.
      const [persistedPayment] = await this.prisma.$transaction([
        this.prisma.payment.create({
          data: {
            id: payment.id,
            ownerId,
            amountInCents: payment.amountInCents,
            status: payment.status,
          },
        }),
        this.prisma.idempotencyRecord.create({
          data: {
            operation: creationOperation,
            ownerScope,
            idempotencyKey: idempotencyRecord.idempotencyKey,
            paymentId: payment.id,
            requestHash: idempotencyRecord.requestHash,
          },
        }),
        this.prisma.paymentCreatedEvent.create({ data: { paymentId: payment.id } }),
      ]);
      return { kind: 'created', payment: this.toDomain(persistedPayment) };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        try {
          const existing = await this.findExistingCreation(ownerId, ownerScope, idempotencyRecord);
          if (existing) return existing;
        } catch (cause) {
          throw persistenceError('create', cause);
        }
      }
      throw persistenceError('create', error);
    }
  }

  private async findExistingCreation(
    ownerId: string,
    ownerScope: string,
    idempotencyRecord: IdempotencyRecord,
  ): Promise<PaymentCreationResult | null> {
    const existing = await this.prisma.idempotencyRecord.findFirst({
      where: {
        operation: creationOperation,
        idempotencyKey: idempotencyRecord.idempotencyKey,
        ownerScope: { in: [reservedLegacyScope, ownerScope] },
      },
      // A reserved legacy key takes precedence over an owned record.
      orderBy: { ownerScope: 'asc' },
      include: { payment: true },
    });
    if (!existing) return null;
    if (existing.ownerScope === reservedLegacyScope || existing.payment.ownerId !== ownerId
      || existing.requestHash !== idempotencyRecord.requestHash) {
      return { kind: 'conflict' };
    }
    return { kind: 'replayed', payment: this.toDomain(existing.payment) };
  }

  async updateStatus(payment: Payment, expectedStatus: PaymentStatus): Promise<Payment | null> {
    const { id, status, updatedAt } = payment;
    try {
      const [persistedPayment] = await this.prisma.$transaction([
        this.prisma.payment.update({
          where: { id, status: expectedStatus },
          data: { status, updatedAt },
        }),
        this.prisma.paymentStatusEvent.create({
          data: { paymentId: id, fromStatus: expectedStatus, toStatus: status, createdAt: updatedAt },
        }),
      ]);
      return this.toDomain(persistedPayment);
    } catch (cause) {
      // A missed conditional update aborts the batch before the event insert.
      if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === 'P2025') return null;
      throw persistenceError('update', cause);
    }
  }

  private toDomain(payment: {
    id: string;
    ownerId: string | null;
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
      payment.updatedAt,
      payment.ownerId
    );
  }
}

export { PrismaPaymentRepository };
