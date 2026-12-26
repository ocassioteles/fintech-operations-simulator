import type { ZodError } from 'zod';
import { AppError } from '../domain/errors/app-error.js';

const publicFields = new Set(['amountInCents', 'idempotencyKey', 'id', 'status']);

export function validationError(error?: ZodError): AppError {
  const details = error?.issues.map(({ code, path }) => {
    const [field] = path;
    return typeof field === 'string' && publicFields.has(field)
      ? { code, field }
      : { code };
  });
  return new AppError('Invalid request input', 400, 'VALIDATION_ERROR', details);
}
