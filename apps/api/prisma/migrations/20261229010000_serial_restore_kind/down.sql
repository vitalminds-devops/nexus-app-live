-- Rollback for 20261229010000_serial_restore_kind. PostgreSQL cannot drop an enum value; it stays unused.
-- Roll back 20261229020000_serial_restore_shape first, which refuses while a restore exists.
SELECT 1;
