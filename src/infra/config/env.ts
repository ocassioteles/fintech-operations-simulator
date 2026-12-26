import dotenv from 'dotenv';
import { z } from 'zod';
import { paymentCredentialsSchema } from './payment-credentials.js';

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(65535))
    .default(3000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required and cannot be empty'),
  PAYMENT_CREDENTIALS: z.string().transform((value, context): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      context.addIssue({ code: 'custom', message: 'Invalid credential configuration' });
      return z.NEVER;
    }
  }).pipe(paymentCredentialsSchema).default({}),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const fields = parsed.error.issues.map(({ path }) => path[0]);
  console.error(JSON.stringify({ level: 'error', code: 'INVALID_CONFIGURATION', fields }));
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
