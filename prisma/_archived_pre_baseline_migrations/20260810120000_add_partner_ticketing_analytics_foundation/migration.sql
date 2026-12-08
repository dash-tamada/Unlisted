-- AlterTable
ALTER TABLE "StaffUser" ADD COLUMN     "organizationId" TEXT,
ADD COLUMN     "permissions" JSONB;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "organizationId" TEXT;

-- DataMigration: the "PARTNER" role value was never wired up to any
-- distinct behavior anywhere in the app (confirmed by inspection before
-- this migration was written) — safe to rename in place to the new,
-- actually-implemented "EVENT_PARTNER" role.
UPDATE "StaffUser" SET "role" = 'EVENT_PARTNER' WHERE "role" = 'PARTNER';

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Gate" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Gate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketType" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "showUpcomingPhasePricing" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketTypeGate" (
    "id" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,
    "gateId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketTypeGate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketPhase" (
    "id" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "scheduledStartAt" TIMESTAMP(3) NOT NULL,
    "scheduledEndAt" TIMESTAMP(3) NOT NULL,
    "activatedAt" TIMESTAMP(3),
    "allocation" INTEGER NOT NULL,
    "soldCount" INTEGER NOT NULL DEFAULT 0,
    "price" INTEGER NOT NULL,
    "maxPerOrder" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "autoAdvanceEnabled" BOOLEAN NOT NULL DEFAULT false,
    "sequence" INTEGER NOT NULL,
    "groupTicketsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupTicketPackage" (
    "id" TEXT NOT NULL,
    "ticketPhaseId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "personCount" INTEGER NOT NULL,
    "discountType" TEXT NOT NULL,
    "discountValue" INTEGER,
    "finalPrice" INTEGER NOT NULL,
    "maxPerOrder" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupTicketPackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffGateAssignment" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "gateId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffGateAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TicketInventoryReservation" (
    "id" TEXT NOT NULL,
    "ticketPhaseId" TEXT NOT NULL,
    "groupTicketPackageId" TEXT,
    "sessionId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'HELD',
    "orderId" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TicketInventoryReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingLink" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "utmContent" TEXT,
    "utmTerm" TEXT,
    "createdByStaffId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrackingLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "ticketPhaseId" TEXT NOT NULL,
    "groupTicketPackageId" TEXT,
    "eventRegistrationId" TEXT,
    "customerId" TEXT,
    "buyerName" TEXT NOT NULL,
    "buyerMobile" TEXT NOT NULL,
    "buyerEmail" TEXT,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "taxAmount" INTEGER NOT NULL DEFAULT 0,
    "totalAmount" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "razorpayOrderId" TEXT,
    "razorpayPaymentId" TEXT,
    "razorpaySignature" TEXT,
    "paymentFailureReason" TEXT,
    "trackingLinkId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ticket" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "ticketPhaseId" TEXT NOT NULL,
    "gateId" TEXT,
    "uniqueCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'VALID',
    "checkedInAt" TIMESTAMP(3),
    "checkedInByStaffId" TEXT,
    "checkedInByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsSession" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "firstSource" TEXT,
    "firstMedium" TEXT,
    "firstCampaign" TEXT,
    "firstContent" TEXT,
    "firstTerm" TEXT,
    "firstReferrer" TEXT,
    "firstTrackingLinkId" TEXT,
    "lastSource" TEXT,
    "lastMedium" TEXT,
    "lastCampaign" TEXT,
    "lastReferrer" TEXT,
    "lastTrackingLinkId" TEXT,
    "deviceType" TEXT,
    "platform" TEXT,
    "browser" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "eventType" TEXT NOT NULL,
    "ticketTypeId" TEXT,
    "ticketPhaseId" TEXT,
    "orderId" TEXT,
    "trackingLinkId" TEXT,
    "source" TEXT,
    "medium" TEXT,
    "campaignParam" TEXT,
    "referrer" TEXT,
    "deviceType" TEXT,
    "platform" TEXT,
    "browser" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorType" TEXT NOT NULL,
    "actorName" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "campaignId" TEXT,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Campaign_organizationId_idx" ON "Campaign"("organizationId");

-- CreateIndex
CREATE INDEX "StaffUser_organizationId_idx" ON "StaffUser"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "Gate_campaignId_code_key" ON "Gate"("campaignId", "code");

-- CreateIndex
CREATE INDEX "Gate_campaignId_idx" ON "Gate"("campaignId");

-- CreateIndex
CREATE INDEX "TicketType_campaignId_idx" ON "TicketType"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketTypeGate_ticketTypeId_gateId_key" ON "TicketTypeGate"("ticketTypeId", "gateId");

-- CreateIndex
CREATE INDEX "TicketTypeGate_gateId_idx" ON "TicketTypeGate"("gateId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketPhase_ticketTypeId_sequence_key" ON "TicketPhase"("ticketTypeId", "sequence");

-- CreateIndex
CREATE INDEX "TicketPhase_ticketTypeId_status_idx" ON "TicketPhase"("ticketTypeId", "status");

-- CreateIndex
CREATE INDEX "GroupTicketPackage_ticketPhaseId_idx" ON "GroupTicketPackage"("ticketPhaseId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffGateAssignment_staffId_gateId_key" ON "StaffGateAssignment"("staffId", "gateId");

-- CreateIndex
CREATE INDEX "StaffGateAssignment_gateId_idx" ON "StaffGateAssignment"("gateId");

-- CreateIndex
CREATE UNIQUE INDEX "TicketInventoryReservation_orderId_key" ON "TicketInventoryReservation"("orderId");

-- CreateIndex
CREATE INDEX "TicketInventoryReservation_ticketPhaseId_status_idx" ON "TicketInventoryReservation"("ticketPhaseId", "status");

-- CreateIndex
CREATE INDEX "TicketInventoryReservation_expiresAt_idx" ON "TicketInventoryReservation"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "TrackingLink_slug_key" ON "TrackingLink"("slug");

-- CreateIndex
CREATE INDEX "TrackingLink_campaignId_idx" ON "TrackingLink"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_razorpayOrderId_key" ON "Order"("razorpayOrderId");

-- CreateIndex
CREATE INDEX "Order_campaignId_status_idx" ON "Order"("campaignId", "status");

-- CreateIndex
CREATE INDEX "Order_ticketPhaseId_idx" ON "Order"("ticketPhaseId");

-- CreateIndex
CREATE INDEX "Order_customerId_idx" ON "Order"("customerId");

-- CreateIndex
CREATE INDEX "Order_trackingLinkId_idx" ON "Order"("trackingLinkId");

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_uniqueCode_key" ON "Ticket"("uniqueCode");

-- CreateIndex
CREATE INDEX "Ticket_campaignId_idx" ON "Ticket"("campaignId");

-- CreateIndex
CREATE INDEX "Ticket_orderId_idx" ON "Ticket"("orderId");

-- CreateIndex
CREATE INDEX "Ticket_campaignId_status_idx" ON "Ticket"("campaignId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsSession_campaignId_sessionId_key" ON "AnalyticsSession"("campaignId", "sessionId");

-- CreateIndex
CREATE INDEX "AnalyticsSession_campaignId_createdAt_idx" ON "AnalyticsSession"("campaignId", "createdAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_campaignId_eventType_createdAt_idx" ON "AnalyticsEvent"("campaignId", "eventType", "createdAt");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_campaignId_sessionId_idx" ON "AnalyticsEvent"("campaignId", "sessionId");

-- CreateIndex
CREATE INDEX "AnalyticsEvent_trackingLinkId_idx" ON "AnalyticsEvent"("trackingLinkId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_campaignId_createdAt_idx" ON "AuditLog"("campaignId", "createdAt");

-- AddForeignKey
ALTER TABLE "StaffUser" ADD CONSTRAINT "StaffUser_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gate" ADD CONSTRAINT "Gate_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTypeGate" ADD CONSTRAINT "TicketTypeGate_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTypeGate" ADD CONSTRAINT "TicketTypeGate_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketPhase" ADD CONSTRAINT "TicketPhase_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupTicketPackage" ADD CONSTRAINT "GroupTicketPackage_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffGateAssignment" ADD CONSTRAINT "StaffGateAssignment_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffGateAssignment" ADD CONSTRAINT "StaffGateAssignment_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_groupTicketPackageId_fkey" FOREIGN KEY ("groupTicketPackageId") REFERENCES "GroupTicketPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLink" ADD CONSTRAINT "TrackingLink_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLink" ADD CONSTRAINT "TrackingLink_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_groupTicketPackageId_fkey" FOREIGN KEY ("groupTicketPackageId") REFERENCES "GroupTicketPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_eventRegistrationId_fkey" FOREIGN KEY ("eventRegistrationId") REFERENCES "EventRegistration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_trackingLinkId_fkey" FOREIGN KEY ("trackingLinkId") REFERENCES "TrackingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_checkedInByStaffId_fkey" FOREIGN KEY ("checkedInByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsSession" ADD CONSTRAINT "AnalyticsSession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_trackingLinkId_fkey" FOREIGN KEY ("trackingLinkId") REFERENCES "TrackingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;
