import { PaymentStatus } from './payment-status.js';
import { AppError } from './errors/app-error.js';

export class Payment {
  constructor(
    public readonly id: string,
    public readonly amountInCents: number,
    public status: PaymentStatus,
    public readonly createdAt: Date,
    public updatedAt: Date
  ) {}

  transitionTo(status: PaymentStatus): void {
    const allowedTransitions: Record<PaymentStatus, PaymentStatus[]> = {
      [PaymentStatus.PENDING]: [PaymentStatus.PROCESSING],
      [PaymentStatus.PROCESSING]: [
        PaymentStatus.SUCCEEDED,
        PaymentStatus.FAILED,
      ],
      [PaymentStatus.SUCCEEDED]: [],
      [PaymentStatus.FAILED]: [],
    };

    if (!allowedTransitions[this.status].includes(status)) {
      throw new AppError(
        `Cannot transition payment from ${this.status} to ${status}`,
        400,
        'INVALID_STATUS_TRANSITION'
      );
    }

    this.status = status;
    this.updatedAt = new Date();
  }
}
