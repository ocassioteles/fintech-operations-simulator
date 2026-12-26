import { AppError } from './errors/app-error.js';
import { Payment } from './payment.js';
import { PaymentStatus } from './payment-status.js';

export type EscrowStatus = 'HELD' | 'RELEASED' | 'RETURNED';
export const PAYER_CONFIRMATION = 'PAYER_CONFIRMATION' as const;

export class Escrow {
  constructor(
    public readonly id: string,
    public readonly paymentId: string,
    public readonly payerId: string,
    public readonly beneficiaryId: string,
    public readonly amountInCents: number,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
    public readonly status: EscrowStatus,
    public readonly releaseCondition: typeof PAYER_CONFIRMATION,
  ) {}

  assertHeld(): void {
    if (this.status !== 'HELD') {
      throw new AppError('Escrow is no longer held', 409, 'INVALID_STATUS_TRANSITION');
    }
  }

  static hold(id: string, payment: Payment, beneficiaryId: string, now: Date): Escrow {
    if (payment.ownerId === null || payment.status !== PaymentStatus.SUCCEEDED) {
      throw new AppError('Payment is not confirmed', 409, 'PAYMENT_NOT_CONFIRMED');
    }
    if (!beneficiaryId || beneficiaryId === payment.ownerId) {
      throw new AppError('Invalid input', 400, 'VALIDATION_ERROR');
    }
    if (!Number.isInteger(payment.amountInCents) || payment.amountInCents < 1 || payment.amountInCents > 2_147_483_647) {
      throw new Error('Invalid persisted payment amount');
    }
    return new Escrow(id, payment.id, payment.ownerId, beneficiaryId, payment.amountInCents,
      now, now, 'HELD', PAYER_CONFIRMATION);
  }
}
