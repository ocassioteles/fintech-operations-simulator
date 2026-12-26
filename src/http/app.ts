import express from 'express';
import { healthRoutes } from './routes/health.routes.js';
import { createPaymentRoutes } from './routes/payment.routes.js';
import { createEscrowRoutes } from './routes/escrow.routes.js';
import { errorHandler } from './middlewares/error-handler.js';
import { parsePaymentJson } from './middlewares/parse-payment-json.js';
import { AppError } from '../domain/errors/app-error.js';
import type { PaymentAuthenticator } from '../application/ports/payment-authenticator.js';
import { env } from '../infra/config/env.js';
import { createClientIdentityLookup, createPaymentAuthenticator } from '../infra/config/payment-credentials.js';

export function createApp(authenticate: PaymentAuthenticator, isClient: (id: string) => boolean = () => false) {
  const app = express();
  app.use(createPaymentRoutes(authenticate));
  app.use(createEscrowRoutes(authenticate, isClient));
  app.use(parsePaymentJson);
  app.use(healthRoutes);

  app.use((req, res, next) => {
    next(new AppError('Route not found', 404, 'NOT_FOUND'));
  });
  app.use(errorHandler);
  return app;
}

export const app = createApp(createPaymentAuthenticator(env.PAYMENT_CREDENTIALS), createClientIdentityLookup(env.PAYMENT_CREDENTIALS));
