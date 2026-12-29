-- AlterEnum (a new value cannot be used in the transaction that adds it; the CHECK follows in the next migration)
ALTER TYPE "AdjustmentKind" ADD VALUE 'SERIAL_RESTORE';
