import { EventEmitter } from 'node:events';
import type { Payment } from '../../domain/payment.js';

type PaymentEventListener = (payment: Payment) => void;

class EventBus {
  private readonly emitter = new EventEmitter();

  onPaymentCreated(listener: PaymentEventListener): () => void {
    this.emitter.on('payment.created', listener);
    return () => this.emitter.off('payment.created', listener);
  }

  onPaymentUpdated(listener: PaymentEventListener): () => void {
    this.emitter.on('payment.updated', listener);
    return () => this.emitter.off('payment.updated', listener);
  }

  emitPaymentCreated(payment: Payment): void {
    this.emitter.emit('payment.created', payment);
  }

  emitPaymentUpdated(payment: Payment): void {
    try {
      this.emitter.emit('payment.updated', payment);
    } catch {
      console.error(JSON.stringify({ level: 'error', code: 'PAYMENT_UPDATE_SIGNAL_FAILED' }));
    }
  }
}

const eventBus = new EventBus();

export { EventBus, eventBus, type PaymentEventListener };
