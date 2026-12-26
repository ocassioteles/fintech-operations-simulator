import { z } from 'zod';
import { createPaymentInputSchema } from '../../application/create-payment.js';
import { PaymentStatus } from '../../domain/payment-status.js';

/**
 * JSON body accepted by POST /payments.
 */
const createPaymentRequestSchema = createPaymentInputSchema.pick({ amountInCents: true });

/**
 * Route parameters accepted by GET /payments/:id.
 */
const getPaymentParamsSchema = z
  .object({
    id: z.string().length(36).regex(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
  })
  .strict();

/**
 * JSON body accepted by PATCH /payments/:id/status.
 */
const updatePaymentStatusRequestSchema = z
  .object({
    status: z.nativeEnum(PaymentStatus),
  })
  .strict();

/**
 * JSON representation returned by POST /payments and GET /payments/:id.
 */
const paymentResponseSchema = z
  .object({
    id: z.string(),
    amountInCents: z.number().int().positive(),
    status: z.nativeEnum(PaymentStatus),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .strict();

type CreatePaymentRequest = z.infer<typeof createPaymentRequestSchema>;
type GetPaymentParams = z.infer<typeof getPaymentParamsSchema>;
type PaymentResponse = z.infer<typeof paymentResponseSchema>;
type UpdatePaymentStatusRequest = z.infer<
  typeof updatePaymentStatusRequestSchema
>;

const paymentHttpStatus = {
  createSuccess: 201,
  replaySuccess: 200,
  retrievalSuccess: 200,
} as const;

export {
  createPaymentRequestSchema,
  getPaymentParamsSchema,
  paymentHttpStatus,
  paymentResponseSchema,
  updatePaymentStatusRequestSchema,
  type CreatePaymentRequest,
  type GetPaymentParams,
  type PaymentResponse,
  type UpdatePaymentStatusRequest,
};
