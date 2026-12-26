import type { Escrow } from '../../domain/escrow.js';

export interface EscrowEvent {
  id: string;
  escrowId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string;
  actorId: string;
  reason: string | null;
  releaseCondition: string;
  createdAt: Date;
}

export interface EscrowCreationRequest {
  payerId: string;
  paymentId: string;
  beneficiaryId: string;
  idempotencyKey: string;
  requestHash: string;
  beneficiaryIsClient: boolean;
}

export interface EscrowResolutionRequest {
  escrow: Escrow;
  actorId: string;
  idempotencyKey: string;
  requestHash: string;
  resolution:
    | { status: 'RELEASED'; reason: null }
    | { status: 'RETURNED'; reason: string };
}

// Creation must check replay first, then validate a new beneficiary and payment,
// and persist the hold, idempotency record and creation event atomically.
export interface EscrowRepository {
  create(input: EscrowCreationRequest): Promise<{ kind: 'created' | 'replayed'; escrow: Escrow }>;
  // Check replay before terminal state and commit the resolution, event and key together.
  resolve(input: EscrowResolutionRequest): Promise<Escrow>;
  findById(id: string): Promise<Escrow | null>;
  findEvents(id: string): Promise<EscrowEvent[]>;
}
