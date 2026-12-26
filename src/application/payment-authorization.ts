import { AppError } from '../domain/errors/app-error.js';
import type { PaymentIdentity, PaymentRole } from './ports/payment-authenticator.js';

export function requirePaymentRole(identity: PaymentIdentity, role: PaymentRole): void {
  if (identity.role !== role) {
    throw new AppError('Insufficient permission', 403, 'FORBIDDEN');
  }
}
