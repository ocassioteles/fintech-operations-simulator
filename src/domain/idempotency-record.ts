export class IdempotencyRecord {
  constructor(
    public readonly idempotencyKey: string,
    public readonly paymentId: string,
    public readonly requestHash: string,
    public readonly createdAt: Date
  ) {}
}
