import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { PaymentAuthenticator } from '../../application/ports/payment-authenticator.js';

export const paymentCredentialsSchema = z.record(
  z.string().length(64).regex(/^[0-9a-f]+$/),
  z.strictObject({
    id: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/),
    role: z.enum(['client', 'operator']),
  }),
).refine((credentials) => {
  const identities = Object.values(credentials);
  return new Set(identities.map(({ id }) => id)).size === identities.length;
});

export function createPaymentAuthenticator(
  credentials: z.infer<typeof paymentCredentialsSchema>,
): PaymentAuthenticator {
  const identities = new Map(Object.entries(credentials));
  return (token) => identities.get(createHash('sha256').update(token).digest('hex'));
}

export function createClientIdentityLookup(
  credentials: z.infer<typeof paymentCredentialsSchema>,
): (id: string) => boolean {
  const clients = new Set(Object.values(credentials)
    .filter(({ role }) => role === 'client')
    .map(({ id }) => id));
  return (id) => clients.has(id);
}
