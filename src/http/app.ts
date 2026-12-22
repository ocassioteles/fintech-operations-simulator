import express from 'express';
import { healthRoutes } from './routes/health.routes.js';
import { paymentRoutes } from './routes/payment.routes.js';
import { errorHandler } from './middlewares/error-handler.js';
import { AppError } from '../domain/errors/app-error.js';

const app = express();

app.use(express.json());

app.use(healthRoutes);
app.use(paymentRoutes);

app.use((req, res, next) => {
  next(new AppError('Route not found', 404, 'NOT_FOUND'));
});

app.use(errorHandler);

export { app };
