-- Optional venue/seating layout for an event.
--
-- Entirely additive: no existing table is altered, and nothing reads these
-- tables unless EventLayout.enabled is true. An event with no layout row
-- behaves exactly as it did before this migration — which is the whole point,
-- since the seat map is a layer on top of ticketing, not a replacement for it.

CREATE TABLE "EventLayout" (
  "id"             TEXT NOT NULL,
  "campaignId"     TEXT NOT NULL,
  "enabled"        BOOLEAN NOT NULL DEFAULT false,
  "canvasWidth"    INTEGER NOT NULL DEFAULT 1200,
  "canvasHeight"   INTEGER NOT NULL DEFAULT 800,
  "gridEnabled"    BOOLEAN NOT NULL DEFAULT true,
  "snapToGrid"     BOOLEAN NOT NULL DEFAULT true,
  "gridSize"       INTEGER NOT NULL DEFAULT 20,
  "canvasSettings" JSONB,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventLayout_pkey" PRIMARY KEY ("id")
);

-- One layout per event — enforced at the DB level so a double-submitted
-- "Enable Layout" can't create two competing maps for the same campaign.
CREATE UNIQUE INDEX "EventLayout_campaignId_key" ON "EventLayout"("campaignId");

CREATE TABLE "EventLayoutElement" (
  "id"              TEXT NOT NULL,
  "layoutId"        TEXT NOT NULL,
  "elementType"     TEXT NOT NULL,
  "shapeType"       TEXT NOT NULL,
  "name"            TEXT NOT NULL,
  "x"               DOUBLE PRECISION NOT NULL,
  "y"               DOUBLE PRECISION NOT NULL,
  "width"           DOUBLE PRECISION NOT NULL,
  "height"          DOUBLE PRECISION NOT NULL,
  "rotation"        DOUBLE PRECISION NOT NULL DEFAULT 0,
  "zIndex"          INTEGER NOT NULL DEFAULT 0,
  "ticketTypeId"    TEXT,
  "gateId"          TEXT,
  "markerKind"      TEXT,
  "points"          JSONB,
  "displaySettings" JSONB,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventLayoutElement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EventLayoutElement_layoutId_idx" ON "EventLayoutElement"("layoutId");
-- Powers the "is this ticket type used on the map?" lookup the ticket-type
-- delete handler runs before allowing a deletion.
CREATE INDEX "EventLayoutElement_ticketTypeId_idx" ON "EventLayoutElement"("ticketTypeId");
CREATE INDEX "EventLayoutElement_gateId_idx" ON "EventLayoutElement"("gateId");

ALTER TABLE "EventLayout"
  ADD CONSTRAINT "EventLayout_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EventLayoutElement"
  ADD CONSTRAINT "EventLayoutElement_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "EventLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  -- SET NULL, not CASCADE: deleting a ticket type must never silently delete
  -- the shape an admin drew, and must never leave a dangling reference
  -- either. The zone survives as an unmapped shape the admin can re-point.
  ADD CONSTRAINT "EventLayoutElement_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "EventLayoutElement_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
