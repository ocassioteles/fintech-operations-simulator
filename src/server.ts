import { app } from './http/app.js';
import { PaymentWorker } from './application/workers/payment-worker.js';
import { WebhookService } from './application/services/webhook-service.js';
import { env } from './infra/config/env.js';
import { prisma } from './infra/database/prisma.js';
import { PrismaPaymentRepository } from './infra/database/prisma-payment-repository.js';
import { eventBus } from './infra/events/event-bus.js';

const paymentRepository = new PrismaPaymentRepository(prisma);
const paymentWorker = new PaymentWorker(paymentRepository, eventBus);
const webhookService = new WebhookService(eventBus);

paymentWorker.start();
webhookService.start();

app.listen(env.PORT, () => {
  console.log(`🚀 Server is listening at http://localhost:${env.PORT}`);
});
