import type { RequestHandler } from 'express';
import { requirePaymentRole } from '../../application/payment-authorization.js';
import type {
  PaymentAuthenticator,
  PaymentIdentity,
  PaymentRole,
} from '../../application/ports/payment-authenticator.js';
import { AppError } from '../../domain/errors/app-error.js';

export type PaymentLocals = { paymentIdentity: PaymentIdentity };

export function authenticatePayment(
  authenticate: PaymentAuthenticator,
  role?: PaymentRole,
): RequestHandler<Record<string, string>, unknown, unknown, unknown, PaymentLocals> {
  return (req, res, next) => {
    const headers = req.headersDistinct.authorization;
    const token = headers?.length === 1
      ? /^Bearer +([A-Za-z0-9_-]{43})$/i.exec(headers[0])?.[1]
      : undefined;
    const identity = token === undefined ? undefined : authenticate(token);
    if (!identity) {
      res.set('WWW-Authenticate', 'Bearer');
      next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
      return;
    }

    if (role) requirePaymentRole(identity, role);
    res.locals.paymentIdentity = identity;
    next();
  };
}
