import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { ManageEscrowUseCase } from '../../application/manage-escrow.js';
import type { PaymentAuthenticator } from '../../application/ports/payment-authenticator.js';
import { validationError } from '../../application/validation-error.js';
import { prisma } from '../../infra/database/prisma.js';
import { PrismaEscrowRepository } from '../../infra/database/prisma-escrow-repository.js';
import { authenticatePayment, type PaymentLocals } from '../middlewares/authenticate-payment.js';
import { parsePaymentJson } from '../middlewares/parse-payment-json.js';
import type { Escrow } from '../../domain/escrow.js';
import type { EscrowEvent } from '../../application/ports/escrow-repository.js';

const input = z.strictObject({ paymentId: z.string(), beneficiaryId: z.string() });
const escrowResponse = z.strictObject({ id: z.string(), paymentId: z.string(), payerId: z.string(),
  beneficiaryId: z.string(), amountInCents: z.number().int().positive(), status: z.enum(['HELD', 'RELEASED', 'RETURNED']),
  releaseCondition: z.literal('PAYER_CONFIRMATION'), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime() });
const eventResponse = z.strictObject({ id: z.string(), escrowId: z.string(), action: z.string(),
  fromStatus: z.string().nullable(), toStatus: z.string(), actorId: z.string(), reason: z.string().nullable(),
  releaseCondition: z.string(), createdAt: z.iso.datetime() });

function escrowDto(value: Escrow) {
  const { id, paymentId, payerId, beneficiaryId, amountInCents, status, releaseCondition, createdAt, updatedAt } = value;
  return escrowResponse.parse({ id, paymentId, payerId, beneficiaryId, amountInCents, status, releaseCondition,
    createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString() });
}
function eventDto(value: EscrowEvent) {
  const { id, escrowId, action, fromStatus, toStatus, actorId, reason, releaseCondition, createdAt } = value;
  return eventResponse.parse({ id, escrowId, action, fromStatus, toStatus, actorId, reason, releaseCondition, createdAt: createdAt.toISOString() });
}

function idempotencyKey(req: Request): string | undefined {
  const keys = req.headersDistinct['x-idempotency-key'];
  return keys?.length === 1 ? keys[0] : undefined;
}

function resolutionId(req: Request): string {
  // The resolution routes match the raw path without captures so auth runs before URI decoding.
  try {
    return decodeURIComponent(req.path.split('/')[2]);
  } catch {
    throw validationError();
  }
}

export function createEscrowRoutes(authenticate: PaymentAuthenticator, isClient: (id: string) => boolean) {
  const router = Router();
  const manage = new ManageEscrowUseCase(new PrismaEscrowRepository(prisma), isClient);
  router.post('/escrows', authenticatePayment(authenticate, 'client'), parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>) => {
      const parsed = input.safeParse(req.body);
      const key = idempotencyKey(req);
      if (!parsed.success || key === undefined) throw validationError();
      const result = await manage.create({ ...parsed.data, idempotencyKey: key }, res.locals.paymentIdentity);
      res.status(result.kind === 'created' ? 201 : 200).json(escrowDto(result.escrow));
    });
  router.post(/^\/escrows\/[^/]+\/release\/?$/i, authenticatePayment(authenticate, 'client'), parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>) => {
      const escrow = await manage.release(resolutionId(req), idempotencyKey(req), req.body, res.locals.paymentIdentity);
      res.json(escrowDto(escrow));
    });
  router.post(/^\/escrows\/[^/]+\/return\/?$/i, authenticatePayment(authenticate, 'operator'), parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>) => {
      const escrow = await manage.returnToPayer(resolutionId(req), idempotencyKey(req), req.body, res.locals.paymentIdentity);
      res.json(escrowDto(escrow));
    });
  router.get('/escrows/:id', authenticatePayment(authenticate), parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>) => {
      res.json(escrowDto(await manage.get(req.params.id, res.locals.paymentIdentity)));
    });
  router.get('/escrows/:id/events', authenticatePayment(authenticate), parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>) => {
      res.json((await manage.events(req.params.id, res.locals.paymentIdentity)).map(eventDto));
    });
  return router;
}
