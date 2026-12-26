export type PaymentRole = 'client' | 'operator';

export interface PaymentIdentity {
  id: string;
  role: PaymentRole;
}

export type PaymentAuthenticator = (token: string) => PaymentIdentity | undefined;
