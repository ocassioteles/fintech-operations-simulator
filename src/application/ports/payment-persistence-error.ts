export class PaymentPersistenceError extends Error {
  constructor(
    public readonly operation: 'create' | 'find' | 'update',
    public readonly unavailable: boolean,
    cause: unknown
  ) {
    super('Payment persistence failed', { cause });
  }
}
