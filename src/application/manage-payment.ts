import { AppError } from '../domain/errors/app-error.js';
import { invalidStatusTransition, type Payment } from '../domain/payment.js';
import type { PaymentStatus } from '../domain/payment-status.js';
import type { PaymentRepository } from './ports/payment-repository.js';
import type { PaymentIdentity } from './ports/payment-authenticator.js';
import { requirePaymentRole } from './payment-authorization.js';
import { transitionPayment } from './transition-payment.js';

export class ManagePaymentUseCase {
  constructor(private readonly payments: PaymentRepository) {}

  async getOwned(id: string, identity: PaymentIdentity): Promise<Payment> {
    if (identity.role !== 'client') throw paymentNotFound();
    const payment = await this.payments.findById(id);
    if (!payment || payment.ownerId !== identity.id) {
      throw paymentNotFound();
    }
    return payment;
  }

  async updateStatus(id: string, status: PaymentStatus, identity: PaymentIdentity): Promise<Payment> {
    requirePaymentRole(identity, 'operator');
    const payment = await this.payments.findById(id);
    if (!payment || payment.ownerId === null) throw paymentNotFound();
    const updated = await transitionPayment(this.payments, payment, status);
    if (!updated) throw invalidStatusTransition();
    return updated;
  }
}

function paymentNotFound(): AppError {
  return new AppError('Payment not found', 404, 'PAYMENT_NOT_FOUND');
}
