import { NextFunction, Request, Response, Router } from 'express';
import { CreatePaymentUseCase } from '../../application/create-payment.js';
import { AppError } from '../../domain/errors/app-error.js';
import type { Payment } from '../../domain/payment.js';
import { prisma } from '../../infra/database/prisma.js';
import { PrismaPaymentRepository } from '../../infra/database/prisma-payment-repository.js';
import { eventBus } from '../../infra/events/event-bus.js';
import {
  createPaymentRequestSchema,
  getPaymentParamsSchema,
  paymentHttpStatus,
  paymentResponseSchema,
  updatePaymentStatusRequestSchema,
} from '../schemas/payment.schema.js';

const router = Router();
const paymentRepository = new PrismaPaymentRepository(prisma);
const createPaymentUseCase = new CreatePaymentUseCase(paymentRepository);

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
    throw new AppError(
      'Invalid payment id',
      paymentHttpStatus.invalidInput,
      'VALIDATION_ERROR',
      validation.error.issues
    );
  }

  return validation.data.id;
}

async function getExistingPayment(id: string): Promise<Payment> {
  const payment = await paymentRepository.findById(id);

  if (!payment) {
    throw new AppError(
      'Payment not found',
      paymentHttpStatus.notFound,
      'PAYMENT_NOT_FOUND'
    );
  }

  return payment;
}

router.post(
  '/payments',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validation = createPaymentRequestSchema.safeParse(req.body);

      if (!validation.success) {
        throw new AppError(
          'Invalid payment request',
          paymentHttpStatus.invalidInput,
          'VALIDATION_ERROR',
          validation.error.issues
        );
      }

      const payment = await createPaymentUseCase.execute({
        ...validation.data,
        idempotencyKey: req.header('x-idempotency-key'),
      });

      eventBus.emitPaymentCreated(payment);

      res.status(paymentHttpStatus.createSuccess).json(toPaymentResponse(payment));
    } catch (error) {
      if (error instanceof AppError) {
        next(error);
        return;
      }

      next(error);
    }
  }
);

router.get(
  '/payments/:id',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const payment = await getExistingPayment(getPaymentId(req.params));

      res.status(paymentHttpStatus.retrievalSuccess).json(toPaymentResponse(payment));
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  '/payments/:id/status',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const validation = updatePaymentStatusRequestSchema.safeParse(req.body);

      if (!validation.success) {
        throw new AppError(
          'Invalid payment status update',
          paymentHttpStatus.invalidInput,
          'VALIDATION_ERROR',
          validation.error.issues
        );
      }

      const payment = await getExistingPayment(getPaymentId(req.params));
      payment.transitionTo(validation.data.status);

      const updatedPayment = await paymentRepository.update(payment);
      eventBus.emitPaymentUpdated(updatedPayment);
      res.status(paymentHttpStatus.retrievalSuccess).json(
        toPaymentResponse(updatedPayment)
      );
    } catch (error) {
      next(error);
    }
  }
);

export { router as paymentRoutes };
