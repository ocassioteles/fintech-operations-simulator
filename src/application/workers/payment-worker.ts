import type { PaymentRepository } from '../ports/payment-repository.js';
import { transitionPayment } from '../transition-payment.js';
import { PaymentStatus } from '../../domain/payment-status.js';
import type { EventBus } from '../../infra/events/event-bus.js';

class PaymentWorker {
  private readonly inFlightPaymentIds = new Set<string>();
  private unsubscribe?: () => void;

  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly eventBus: EventBus,
    private readonly processingDelayMs = 25
  ) {}

  start(): void {
    if (this.unsubscribe) {
      return;
    }

    this.unsubscribe = this.eventBus.onPaymentCreated((payment) => {
      void this.process(payment.id);
    });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  private async process(paymentId: string): Promise<void> {
    if (this.inFlightPaymentIds.has(paymentId)) {
      return;
    }

    this.inFlightPaymentIds.add(paymentId);

    try {
      const payment = await this.paymentRepository.findById(paymentId);

      if (!payment || payment.status !== PaymentStatus.PENDING) {
        return;
      }

      const processingPayment = await transitionPayment(this.paymentRepository, payment, PaymentStatus.PROCESSING);
      if (!processingPayment) return;
      this.eventBus.emitPaymentUpdated(processingPayment);

      await new Promise<void>((resolve) => {
        setTimeout(resolve, this.processingDelayMs);
      });

      const currentPayment = await this.paymentRepository.findById(paymentId);

      if (!currentPayment || currentPayment.status !== PaymentStatus.PROCESSING) {
        return;
      }

      const completedPayment = await transitionPayment(this.paymentRepository, currentPayment, PaymentStatus.SUCCEEDED);
      if (completedPayment) this.eventBus.emitPaymentUpdated(completedPayment);
    } catch {
      console.error(JSON.stringify({ level: 'error', code: 'PAYMENT_PROCESSING_FAILED' }));
    } finally {
      this.inFlightPaymentIds.delete(paymentId);
    }
  }
}

export { PaymentWorker };
