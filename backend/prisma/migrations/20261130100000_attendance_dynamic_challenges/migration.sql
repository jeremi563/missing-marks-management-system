-- Add a short-lived rotating challenge expiry to existing attendance sessions.
ALTER TABLE "attendance_sessions"
ADD COLUMN "access_token_expires_at" TIMESTAMP(3);

-- Existing active QR links are known in deployment; give them a short initial
-- expiry rather than preserving a challenge indefinitely. Lecturers can rotate
-- the challenge immediately from the active session controls.
UPDATE "attendance_sessions"
SET "access_token_expires_at" = CURRENT_TIMESTAMP + INTERVAL '30 seconds'
WHERE "status" = 'active'
  AND "access_token_hash" IS NOT NULL;

CREATE INDEX "attendance_sessions_status_access_token_expires_at_idx"
ON "attendance_sessions"("status", "access_token_expires_at");
