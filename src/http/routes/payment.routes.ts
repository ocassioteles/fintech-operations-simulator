import { Router, type Request, type Response } from 'express';
import { CreatePaymentUseCase } from '../../application/create-payment.js';
import { ManagePaymentUseCase } from '../../application/manage-payment.js';
import type { PaymentAuthenticator } from '../../application/ports/payment-authenticator.js';
import { validationError } from '../../application/validation-error.js';
import type { Payment } from '../../domain/payment.js';
import { prisma } from '../../infra/database/prisma.js';
import { PrismaPaymentRepository } from '../../infra/database/prisma-payment-repository.js';
import { eventBus } from '../../infra/events/event-bus.js';
import { authenticatePayment, type PaymentLocals } from '../middlewares/authenticate-payment.js';
import { parsePaymentJson } from '../middlewares/parse-payment-json.js';
import {
  createPaymentRequestSchema,
  getPaymentParamsSchema,
  paymentHttpStatus,
  paymentResponseSchema,
  updatePaymentStatusRequestSchema,
} from '../schemas/payment.schema.js';

function toPaymentResponse(payment: Payment) {
  return paymentResponseSchema.parse({
    id: payment.id,
    amountInCents: payment.amountInCents,
    status: payment.status,
    createdAt: payment.createdAt.toISOString(),
    updatedAt: payment.updatedAt.toISOString(),
  });
}

function getPaymentId(params: unknown): string {
  const validation = getPaymentParamsSchema.safeParse(params);

  if (!validation.success) {
    throw validationError(validation.error);
  }

  return validation.data.id;
}

export function createPaymentRoutes(authenticate: PaymentAuthenticator) {
  const router = Router();
  const paymentRepository = new PrismaPaymentRepository(prisma);
  const createPayment = new CreatePaymentUseCase(paymentRepository);
  const managePayment = new ManagePaymentUseCase(paymentRepository);

  router.post(
    '/payments',
    authenticatePayment(authenticate, 'client'),
    parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>): Promise<void> => {
      const validation = createPaymentRequestSchema.safeParse(req.body);

      if (!validation.success) {
        throw validationError(validation.error);
      }

      const keyHeaders = req.headersDistinct['x-idempotency-key'];
      if (keyHeaders?.length !== 1) {
        throw validationError();
      }

      const { kind, payment } = await createPayment.execute({
        ...validation.data,
        idempotencyKey: keyHeaders[0],
      }, res.locals.paymentIdentity);

      const body = toPaymentResponse(payment);
      if (kind === 'created') {
        try {
          eventBus.emitPaymentCreated(payment);
        } catch {
          console.error(JSON.stringify({ level: 'error', code: 'PAYMENT_CREATION_SIGNAL_FAILED' }));
        }
      }
      const status = kind === 'created' ? paymentHttpStatus.createSuccess : paymentHttpStatus.replaySuccess;
      res.status(status).json(body);
    }
  );

  router.get(
    '/payments/:id',
    authenticatePayment(authenticate),
    parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>): Promise<void> => {
      const payment = await managePayment.getOwned(getPaymentId(req.params), res.locals.paymentIdentity);
      res.status(paymentHttpStatus.retrievalSuccess).json(toPaymentResponse(payment));
    }
  );

  router.patch(
    '/payments/:id/status',
    authenticatePayment(authenticate, 'operator'),
    parsePaymentJson,
    async (req: Request, res: Response<unknown, PaymentLocals>): Promise<void> => {
      const validation = updatePaymentStatusRequestSchema.safeParse(req.body);

      if (!validation.success) {
        throw validationError(validation.error);
      }

      const updatedPayment = await managePayment.updateStatus(
        getPaymentId(req.params), validation.data.status, res.locals.paymentIdentity,
      );
      eventBus.emitPaymentUpdated(updatedPayment);
      res.status(paymentHttpStatus.retrievalSuccess).json(
        toPaymentResponse(updatedPayment)
      );
    }
  );

  return router;
}
