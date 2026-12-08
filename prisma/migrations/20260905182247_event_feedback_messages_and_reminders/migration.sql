-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "reminder24hSentAt" TIMESTAMP(3),
ADD COLUMN "reminder1hSentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EventFeedbackForm" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Event Feedback',
    "description" TEXT,
    "requireOtp" BOOLEAN NOT NULL DEFAULT false,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "lastSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventFeedbackForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventFeedbackResponse" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "otpVerified" BOOLEAN NOT NULL DEFAULT false,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventFeedbackResponse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventCustomMessage" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "recipientCount" INTEGER NOT NULL,
    "failedCount" INTEGER NOT NULL DEFAULT 0,
    "sentByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventCustomMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EventFeedbackForm_campaignId_key" ON "EventFeedbackForm"("campaignId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventFeedbackResponse_formId_mobile_key" ON "EventFeedbackResponse"("formId" ASC, "mobile" ASC);

-- CreateIndex
CREATE INDEX "EventFeedbackResponse_formId_createdAt_idx" ON "EventFeedbackResponse"("formId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "EventCustomMessage_campaignId_createdAt_idx" ON "EventCustomMessage"("campaignId" ASC, "createdAt" ASC);

-- AddForeignKey
ALTER TABLE "EventFeedbackForm" ADD CONSTRAINT "EventFeedbackForm_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventFeedbackResponse" ADD CONSTRAINT "EventFeedbackResponse_formId_fkey" FOREIGN KEY ("formId") REFERENCES "EventFeedbackForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventCustomMessage" ADD CONSTRAINT "EventCustomMessage_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
