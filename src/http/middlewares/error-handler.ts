import { Request, Response, NextFunction } from 'express';
import { PaymentPersistenceError } from '../../application/ports/payment-persistence-error.js';
import { validationError } from '../../application/validation-error.js';
import { AppError } from '../../domain/errors/app-error.js';

function toHttpError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  // Express uses URIError with status 400 when decoding a route parameter fails.
  if (error instanceof URIError && 'status' in error && error.status === 400) {
    return validationError();
  }
  if (error instanceof PaymentPersistenceError) {
    if (error.unavailable) {
      return new AppError('Service temporarily unavailable', 503, 'SERVICE_UNAVAILABLE');
    }
    if (error.operation === 'create') {
      return new AppError('Unable to create payment', 500, 'PAYMENT_CREATION_FAILED');
    }
  }
  return new AppError('An unexpected error occurred.', 500, 'INTERNAL_SERVER_ERROR');
}

export function errorHandler(
  error: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const httpError = toHttpError(error);
  if (httpError.statusCode >= 500) {
    console.error(JSON.stringify({ level: 'error', code: httpError.code, status: httpError.statusCode }));
  }

  res.status(httpError.statusCode).json({
    error: {
      code: httpError.code,
      message: httpError.message,
      details: httpError.details,
    },
  });
}
