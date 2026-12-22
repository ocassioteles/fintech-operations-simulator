import { z } from 'zod';
import { PaymentStatus } from '../../domain/payment-status.js';

/**
 * JSON body accepted by POST /payments.
 */
const createPaymentRequestSchema = z
  .object({
    amountInCents: z
      .number()
      .int('amountInCents must be an integer')
      .positive('amountInCents must be greater than zero'),
  })
  .strict();

/**
 * Route parameters accepted by GET /payments/:id.
 */
const getPaymentParamsSchema = z
  .object({
    id: z.string().min(1, 'id is required'),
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
  retrievalSuccess: 200,
  invalidInput: 400,
  notFound: 404,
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
