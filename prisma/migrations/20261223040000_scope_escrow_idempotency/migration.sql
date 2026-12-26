-- Preserve one idempotency record per escrow operation, including existing creates.
BEGIN;
CREATE UNIQUE INDEX "EscrowIdempotency_escrowId_operation_key" ON "EscrowIdempotency"("escrowId", "operation");
DROP INDEX "EscrowIdempotency_escrowId_key";
COMMIT;
