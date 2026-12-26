import { randomUUID } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';
import type { EscrowCreationRequest, EscrowRepository, EscrowResolutionRequest } from '../../application/ports/escrow-repository.js';
import { PaymentPersistenceError } from '../../application/ports/payment-persistence-error.js';
import { Escrow, PAYER_CONFIRMATION, type EscrowStatus } from '../../domain/escrow.js';
import { AppError } from '../../domain/errors/app-error.js';
import { Payment } from '../../domain/payment.js';
import { PaymentStatus } from '../../domain/payment-status.js';

const operation = 'escrow.create';
const unavailable = new Set(['P1001', 'P1002', 'P1008', 'P2024', 'P2034']);

function sqliteCode(error: unknown): number | undefined {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2010') return undefined;
  const code = error.meta?.code;
  if (typeof code !== 'string' || !/^\d+$/.test(code)) return undefined;
  return Number(code);
}

function persistenceError(error: unknown) {
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code
    : error instanceof Prisma.PrismaClientInitializationError ? error.errorCode : undefined;
  const sqlite = sqliteCode(error);
  const locked = sqlite !== undefined && ((sqlite & 0xff) === 5 || (sqlite & 0xff) === 6);
  return new PaymentPersistenceError('find', locked || (code !== undefined && unavailable.has(code)), error);
}

function isUniqueConflict(error: unknown): boolean {
  const sqlite = sqliteCode(error);
  return error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2002' || sqlite === 1555 || sqlite === 2067);
}

function idempotencyConflict(): AppError {
  return new AppError('Idempotency key is unavailable', 409, 'IDEMPOTENCY_KEY_CONFLICT');
}

export class PrismaEscrowRepository implements EscrowRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private toDomain(row: { id: string; paymentId: string; payerId: string; beneficiaryId: string;
    amountInCents: number; createdAt: Date; updatedAt: Date; status: string; releaseCondition: string }): Escrow {
    if (row.releaseCondition !== PAYER_CONFIRMATION || !['HELD', 'RELEASED', 'RETURNED'].includes(row.status)) {
      throw new Error('Invalid persisted escrow');
    }
    return new Escrow(row.id, row.paymentId, row.payerId, row.beneficiaryId, row.amountInCents,
      row.createdAt, row.updatedAt, row.status as EscrowStatus, PAYER_CONFIRMATION);
  }

  private findKey(ownerId: string, operation: string, idempotencyKey: string) {
    return this.prisma.escrowIdempotency.findUnique({
      where: { ownerId_operation_idempotencyKey: { ownerId, operation, idempotencyKey } },
      include: { escrow: true },
    });
  }

  private async existing(input: EscrowCreationRequest) {
    const record = await this.findKey(input.payerId, operation, input.idempotencyKey);
    if (!record) return null;
    if (record.requestHash !== input.requestHash || record.escrow.payerId !== input.payerId) {
      throw idempotencyConflict();
    }
    return { kind: 'replayed' as const, escrow: this.toDomain(record.escrow) };
  }

  async create(input: EscrowCreationRequest) {
    try {
      const replay = await this.existing(input);
      if (replay) return replay;
      const payment = await this.prisma.payment.findUnique({ where: { id: input.paymentId } });
      if (!payment || payment.ownerId !== input.payerId) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
      if (!input.beneficiaryIsClient) throw new AppError('Invalid input', 400, 'VALIDATION_ERROR');
      const now = new Date();
      const hold = Escrow.hold(randomUUID(), new Payment(payment.id, payment.amountInCents,
        payment.status as PaymentStatus, payment.createdAt, payment.updatedAt, payment.ownerId), input.beneficiaryId, now);
      try {
        // The first statement takes the SQLite write lock and rechecks the snapshot.
        const [inserted, , , created] = await this.prisma.$transaction([
          this.prisma.$executeRaw`INSERT INTO "Escrow"
            ("id", "paymentId", "payerId", "beneficiaryId", "amountInCents", "status", "releaseCondition", "createdAt", "updatedAt")
            SELECT ${hold.id}, "id", "ownerId", ${hold.beneficiaryId}, "amountInCents", 'HELD', ${PAYER_CONFIRMATION}, ${now}, ${now}
            FROM "Payment" WHERE "id" = ${hold.paymentId} AND "ownerId" = ${hold.payerId}
              AND "status" = 'SUCCEEDED' AND "amountInCents" = ${hold.amountInCents}`,
          this.prisma.escrowIdempotency.create({ data: { ownerId: input.payerId, operation,
            idempotencyKey: input.idempotencyKey, requestHash: input.requestHash, escrowId: hold.id } }),
          this.prisma.escrowEvent.create({ data: { id: randomUUID(), escrowId: hold.id, action: 'CREATED',
            fromStatus: null, toStatus: 'HELD', actorId: input.payerId, reason: null,
            releaseCondition: PAYER_CONFIRMATION, createdAt: now } }),
          this.prisma.escrow.findUniqueOrThrow({ where: { id: hold.id } }),
        ]);
        if (inserted !== 1) throw new Error('Escrow insert did not create a row');
        return { kind: 'created' as const, escrow: this.toDomain(created) };
      } catch (error) {
        if (isUniqueConflict(error)) {
          const racedReplay = await this.existing(input);
          if (racedReplay) return racedReplay;
          if (await this.prisma.escrow.findUnique({ where: { paymentId: input.paymentId } })) {
            throw new AppError('Payment already held', 409, 'PAYMENT_ALREADY_HELD');
          }
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
          const current = await this.prisma.payment.findUnique({ where: { id: input.paymentId } });
          if (!current || current.ownerId !== input.payerId) throw new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
          if (current.status !== 'SUCCEEDED' || current.amountInCents !== hold.amountInCents) {
            throw new AppError('Payment changed', 409, 'PAYMENT_NOT_CONFIRMED');
          }
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw persistenceError(error);
    }
  }

  private async resolutionReplay(input: EscrowResolutionRequest, operation: string) {
    const record = await this.findKey(input.actorId, operation, input.idempotencyKey);
    if (!record) return null;
    if (record.escrowId !== input.escrow.id || record.requestHash !== input.requestHash) {
      throw idempotencyConflict();
    }
    if (input.resolution.status === 'RELEASED' && record.escrow.payerId !== input.actorId) {
      throw new AppError('Escrow not found', 404, 'ESCROW_NOT_FOUND');
    }
    return this.toDomain(record.escrow);
  }

  async resolve(input: EscrowResolutionRequest) {
    const { escrow, actorId, idempotencyKey, requestHash, resolution } = input;
    const isRelease = resolution.status === 'RELEASED';
    const operation = isRelease ? 'escrow.release' : 'escrow.return';
    const scope = { id: escrow.id, ...(isRelease ? { payerId: actorId } : {}) };
    try {
      const replay = await this.resolutionReplay(input, operation);
      if (replay) return replay;
      escrow.assertHeld();
      const now = new Date();
      try {
        // update rejects a failed state guard, aborting the event and key writes in the batch.
        const [updated] = await this.prisma.$transaction([
          this.prisma.escrow.update({
            where: { ...scope, status: 'HELD' },
            data: { status: resolution.status, updatedAt: now },
          }),
          this.prisma.escrowEvent.create({ data: {
            id: randomUUID(), escrowId: escrow.id, action: resolution.status, fromStatus: 'HELD',
            toStatus: resolution.status, actorId, reason: resolution.reason,
            releaseCondition: escrow.releaseCondition, createdAt: now,
          } }),
          this.prisma.escrowIdempotency.create({ data: {
            ownerId: actorId, operation, idempotencyKey, requestHash, escrowId: escrow.id, createdAt: now,
          } }),
        ]);
        return this.toDomain(updated);
      } catch (error) {
        const lostUpdate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025';
        if (lostUpdate) {
          const current = await this.prisma.escrow.findUnique({ where: scope });
          if (!current) throw new AppError('Escrow not found', 404, 'ESCROW_NOT_FOUND');
          const racedReplay = await this.resolutionReplay(input, operation);
          if (racedReplay) return racedReplay;
          this.toDomain(current).assertHeld();
        } else if (isUniqueConflict(error)) {
          const racedReplay = await this.resolutionReplay(input, operation);
          if (racedReplay) return racedReplay;
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw persistenceError(error);
    }
  }

  async findById(id: string) {
    try {
      const row = await this.prisma.escrow.findUnique({ where: { id } });
      return row ? this.toDomain(row) : null;
    } catch (error) { throw persistenceError(error); }
  }

  async findEvents(escrowId: string) {
    try {
      return await this.prisma.escrowEvent.findMany({ where: { escrowId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    } catch (error) { throw persistenceError(error); }
  }
}
