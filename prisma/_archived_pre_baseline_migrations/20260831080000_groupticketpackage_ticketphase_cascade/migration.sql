-- Deleting an event cascades to its TicketPhases; GroupTicketPackage (group
-- ticketing config tied to a phase) was RESTRICT, which blocked the delete
-- with a FK violation. Config should follow its phase, so switch to CASCADE.
ALTER TABLE "GroupTicketPackage" DROP CONSTRAINT "GroupTicketPackage_ticketPhaseId_fkey";
ALTER TABLE "GroupTicketPackage" ADD CONSTRAINT "GroupTicketPackage_ticketPhaseId_fkey"
  FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"(id) ON DELETE CASCADE ON UPDATE CASCADE;
