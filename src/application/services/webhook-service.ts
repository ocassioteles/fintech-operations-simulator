import type { PaymentStatus } from '../../domain/payment-status.js';
import type { EventBus } from '../../infra/events/event-bus.js';
import type { Payment } from '../../domain/payment.js';

type WebhookDelivery = {
  endpoint: string;
  paymentId: string;
  status: PaymentStatus;
  deliveredAt: Date;
};

class WebhookService {
  private readonly deliveries: WebhookDelivery[] = [];
  private unsubscribe?: () => void;

  constructor(
    private readonly eventBus: EventBus,
    private readonly endpoint = 'http://mock-webhook.local/payments',
    private readonly deliveryDelayMs = 0
  ) {}

  start(): void {
    if (this.unsubscribe) {
      return;
    }

    this.unsubscribe = this.eventBus.onPaymentUpdated((payment) => {
      void this.deliver(payment);
    });
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  wasDelivered(paymentId: string, status?: PaymentStatus): boolean {
    return this.deliveries.some(
      (delivery) =>
        delivery.paymentId === paymentId &&
        (status === undefined || delivery.status === status)
    );
  }

  private async deliver(payment: Payment): Promise<void> {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, this.deliveryDelayMs);
    });

    this.deliveries.push({
      endpoint: this.endpoint,
      paymentId: payment.id,
      status: payment.status,
      deliveredAt: new Date(),
    });
  }
}

export { WebhookService, type WebhookDelivery };
