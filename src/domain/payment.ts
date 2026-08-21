import { PaymentStatus } from './payment-status.js';

export class Payment {
  constructor(
    public readonly id: string,
    public readonly amountInCents: number,
    public status: PaymentStatus,
    public readonly createdAt: Date,
    public updatedAt: Date
  ) {}
}
