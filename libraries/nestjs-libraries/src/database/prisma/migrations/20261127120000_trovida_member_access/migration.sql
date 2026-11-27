-- Trovida member access: a Trovida suspension of the store owner ends the
-- organisation's Postiz access (web sessions, public API key, OAuth apps,
-- MCP, publishing) until it is lifted. "trovidaSuspendedAt" marks the
-- organisation; "disabledByTrovida" marks the memberships the suspension
-- disabled, so a lift re-enables only those. Additive, non-destructive.
ALTER TABLE "Organization" ADD COLUMN "trovidaSuspendedAt" TIMESTAMP(3);
ALTER TABLE "UserOrganization" ADD COLUMN "disabledByTrovida" BOOLEAN NOT NULL DEFAULT false;
