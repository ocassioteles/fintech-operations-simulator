import { createHash } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../domain/errors/app-error.js';
import type { PaymentIdentity } from './ports/payment-authenticator.js';
import type { EscrowRepository } from './ports/escrow-repository.js';
import { requirePaymentRole } from './payment-authorization.js';
import { validationError } from './validation-error.js';

const escrowId = z.string().length(36).regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
const key = z.string().min(1).max(128).regex(/^[A-Za-z0-9._-]+$/);
const createEscrowInput = z.strictObject({
  paymentId: escrowId,
  beneficiaryId: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
  idempotencyKey: key,
});
const resolutionTarget = z.strictObject({ id: escrowId, idempotencyKey: key });
const releaseBody = z.strictObject({ confirm: z.literal(true) });
const returnBody = z.strictObject({
  reason: z.string().refine((value) => !/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(value)).trim()
    .refine((value) => value.length > 0 && [...value].length <= 500),
});

function requestHash(payload: object): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function notFound(): AppError {
  return new AppError('Escrow not found', 404, 'ESCROW_NOT_FOUND');
}

export class ManageEscrowUseCase {
  constructor(
    private readonly repository: EscrowRepository,
    private readonly isClient: (id: string) => boolean,
  ) {}

  async create(input: unknown, identity: PaymentIdentity) {
    requirePaymentRole(identity, 'client');
    const parsed = createEscrowInput.safeParse(input);
    if (!parsed.success) throw validationError();
    const { paymentId, beneficiaryId, idempotencyKey } = parsed.data;
    return this.repository.create({ payerId: identity.id, paymentId, beneficiaryId, idempotencyKey,
      requestHash: requestHash({ paymentId, beneficiaryId }),
      beneficiaryIsClient: beneficiaryId !== identity.id && this.isClient(beneficiaryId) });
  }

  async release(id: unknown, idempotencyKey: unknown, body: unknown, identity: PaymentIdentity) {
    requirePaymentRole(identity, 'client');
    const target = resolutionTarget.safeParse({ id, idempotencyKey });
    const parsed = releaseBody.safeParse(body);
    if (!target.success || !parsed.success) throw validationError();
    const escrow = await this.get(target.data.id, identity);
    if (escrow.payerId !== identity.id) throw notFound();
    return this.repository.resolve({
      escrow, actorId: identity.id, idempotencyKey: target.data.idempotencyKey,
      requestHash: requestHash({ escrowId: escrow.id, confirm: parsed.data.confirm }),
      resolution: { status: 'RELEASED', reason: null },
    });
  }

  async returnToPayer(id: unknown, idempotencyKey: unknown, body: unknown, identity: PaymentIdentity) {
    requirePaymentRole(identity, 'operator');
    const target = resolutionTarget.safeParse({ id, idempotencyKey });
    const parsed = returnBody.safeParse(body);
    if (!target.success || !parsed.success) throw validationError();
    const escrow = await this.get(target.data.id, identity);
    return this.repository.resolve({
      escrow, actorId: identity.id, idempotencyKey: target.data.idempotencyKey,
      requestHash: requestHash({ escrowId: escrow.id, reason: parsed.data.reason }),
      resolution: { status: 'RETURNED', reason: parsed.data.reason },
    });
  }

  async get(id: unknown, identity: PaymentIdentity) {
    const parsed = escrowId.safeParse(id);
    if (!parsed.success) throw validationError();
    const escrow = await this.repository.findById(parsed.data);
    if (!escrow || (identity.role !== 'operator' && identity.id !== escrow.payerId && identity.id !== escrow.beneficiaryId)) {
      throw notFound();
    }
    return escrow;
  }

  async events(id: unknown, identity: PaymentIdentity) {
    const escrow = await this.get(id, identity);
    return this.repository.findEvents(escrow.id);
  }
}
