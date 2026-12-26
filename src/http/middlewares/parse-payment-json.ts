import express, { type RequestHandler } from 'express';
import { validationError } from '../../application/validation-error.js';
import { AppError } from '../../domain/errors/app-error.js';
import { verifyJsonEncoding } from './verify-json-encoding.js';

const parseJson = express.json({
  limit: 102_400,
  verify(_req, _res, body, encoding) {
    verifyJsonEncoding(body, encoding);
  },
});

export const parsePaymentJson: RequestHandler = (req, res, next) => {
  parseJson(req, res, (error?: unknown) => {
    if (error instanceof Error && 'status' in error) {
      if (error.status === 413) {
        next(new AppError('Request body is too large', 413, 'PAYLOAD_TOO_LARGE'));
        return;
      }
      if (error.status === 400 || error.status === 403 || error.status === 415) {
        next(validationError());
        return;
      }
    }
    next(error);
  });
};
