import type { Payment } from '../domain/payment.js';
import type { PaymentStatus } from '../domain/payment-status.js';
import type { PaymentRepository } from './ports/payment-repository.js';

export function transitionPayment(
  payments: PaymentRepository,
  payment: Payment,
  status: PaymentStatus
): Promise<Payment | null> {
  const expectedStatus = payment.status;
  payment.transitionTo(status);
  return payments.updateStatus(payment, expectedStatus);
}
