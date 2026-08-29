/**
 * Persists the outcome of one payment-creation request for an idempotency key.
 *
 * The record deliberately stores only the key, a hash of the canonical request
 * payload, and the resulting payment identifier. It has a one-to-one
 * relationship with Payment: each record references one payment and a payment
 * may have at most one idempotency record.
 */
export class IdempotencyRecord {
  constructor(
    public readonly idempotencyKey: string,
    public readonly paymentId: string,
    public readonly requestHash: string,
    public readonly createdAt: Date
  ) {}
}
