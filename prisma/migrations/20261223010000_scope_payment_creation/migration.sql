BEGIN IMMEDIATE;

CREATE TABLE "new_IdempotencyRecord" (
    "operation" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "ownerScope" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("operation", "idempotencyKey", "ownerScope"),
    CONSTRAINT "IdempotencyRecord_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- The empty scope reserves pre-ownership keys for this operation.
INSERT INTO "new_IdempotencyRecord" ("operation", "idempotencyKey", "ownerScope", "paymentId", "requestHash", "createdAt")
SELECT 'payment.create', r."idempotencyKey", COALESCE('client:' || p."ownerId", ''),
       r."paymentId", r."requestHash", r."createdAt"
FROM "IdempotencyRecord" r LEFT JOIN "Payment" p ON p."id" = r."paymentId";

DROP TABLE "IdempotencyRecord";
ALTER TABLE "new_IdempotencyRecord" RENAME TO "IdempotencyRecord";
CREATE UNIQUE INDEX "IdempotencyRecord_paymentId_key" ON "IdempotencyRecord"("paymentId");

CREATE TABLE "PaymentCreatedEvent" (
    "paymentId" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentCreatedEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
