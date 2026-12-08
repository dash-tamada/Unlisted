-- CreateTable
CREATE TABLE "Admin" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Admin_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Advertisement" (
    "id" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "linkUrl" TEXT,
    "title" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "placement" TEXT NOT NULL DEFAULT 'TOP',
    "mobileImageUrl" TEXT,

    CONSTRAINT "Advertisement_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "Attempt" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "totalQuestions" INTEGER NOT NULL,
    "correctCount" INTEGER NOT NULL DEFAULT 0,
    "incorrectCount" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL DEFAULT 0,
    "percentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "answers" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submittedAt" TIMESTAMP(3),
    "rewardWon" TEXT,
    "displaySessionId" TEXT,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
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

-- CreateTable
CREATE TABLE "Campaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "startMediaUrl" TEXT,
    "startMediaType" TEXT,
    "startDurationSeconds" INTEGER NOT NULL DEFAULT 4,
    "landingMediaUrl" TEXT,
    "landingMediaType" TEXT,
    "musicUrl" TEXT,
    "goLiveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "musicDurationSeconds" INTEGER,
    "logoUrl" TEXT,
    "organizerName" TEXT,
    "subtitle" TEXT,
    "description" TEXT,
    "themeColor" TEXT,
    "ctaText" TEXT,
    "estimatedMinutes" INTEGER,
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "prizes" JSONB,
    "rules" JSONB,
    "faq" JSONB,
    "footerLinks" JSONB,
    "type" TEXT,
    "wheelImageUrl" TEXT,
    "wheelSegments" JSONB,
    "maxParticipants" INTEGER,
    "walkInEnabled" BOOLEAN NOT NULL DEFAULT false,
    "eventRegistrationEnabled" BOOLEAN NOT NULL DEFAULT false,
    "eventBannerUrl" TEXT,
    "eventDescription" TEXT,
    "eventAgeFieldEnabled" BOOLEAN NOT NULL DEFAULT false,
    "eventCustomFields" JSONB,
    "otpVerificationRequired" BOOLEAN NOT NULL DEFAULT true,
    "eventMaxRegistrations" INTEGER,
    "category" TEXT,
    "venue" TEXT,
    "competitionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "walkInCustomFields" JSONB,
    "eventDetailBannerUrl" TEXT,
    "durationLabel" TEXT,
    "ageGroup" TEXT,
    "language" TEXT,
    "genre" TEXT,
    "tags" JSONB,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,
    "priceAmount" INTEGER,
    "fillingFast" BOOLEAN NOT NULL DEFAULT false,
    "bestSuitedFor" TEXT,
    "eventRegistrationEmbedCode" TEXT,
    "propertyLocationName" TEXT,
    "propertyLocationAddress" TEXT,
    "spotlightImageUrl" TEXT,
    "eventBookingBannerUrl" TEXT,
    "organizationId" TEXT,
    "placeOfSupplyCode" TEXT,
    "placeOfSupplyName" TEXT,
    "cgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "sgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "priceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
    "hsnSacCode" TEXT,
    "approvalStatus" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
    "submittedAt" TIMESTAMP(3),
    "submittedByStaffId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByName" TEXT,
    "approvalRemarks" TEXT,
    "salesPaused" BOOLEAN NOT NULL DEFAULT false,
    "city" TEXT,
    "externalScreenEnabled" BOOLEAN NOT NULL DEFAULT false,
    "standaloneActivity" BOOLEAN NOT NULL DEFAULT false,
    "activityCategory" TEXT NOT NULL DEFAULT 'COMPETITION',
    "activityEnabled" BOOLEAN NOT NULL DEFAULT false,
    "activityFormConfig" JSONB,
    "fotoowlEventId" INTEGER,
    "venueLink" TEXT,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Campaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyContact" (
    "id" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "age" INTEGER,
    "gender" TEXT,
    "eventName" TEXT,
    "notes" TEXT,
    "importedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceName" TEXT,

    CONSTRAINT "CompanyContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Coupon" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "discountType" TEXT NOT NULL,
    "percentBp" INTEGER,
    "flatPaise" INTEGER,
    "maxDiscountPaise" INTEGER,
    "minOrderPaise" INTEGER NOT NULL DEFAULT 0,
    "totalRedemptionLimit" INTEGER,
    "perCustomerLimit" INTEGER,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "active" BOOLEAN NOT NULL DEFAULT true,
    "redeemedCount" INTEGER NOT NULL DEFAULT 0,
    "createdByStaffId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponRedemption" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "couponCode" TEXT NOT NULL,
    "customerId" TEXT,
    "buyerName" TEXT NOT NULL,
    "buyerMobile" TEXT NOT NULL,
    "buyerEmail" TEXT,
    "discountPaise" INTEGER NOT NULL,
    "orderGrossPaise" INTEGER NOT NULL,
    "orderTotalPaise" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "reservedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "redeemedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "releaseReason" TEXT,

    CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponTicketPhase" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "ticketPhaseId" TEXT NOT NULL,

    CONSTRAINT "CouponTicketPhase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponTicketType" (
    "id" TEXT NOT NULL,
    "couponId" TEXT NOT NULL,
    "ticketTypeId" TEXT NOT NULL,

    CONSTRAINT "CouponTicketType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "mobile" TEXT,
    "name" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isAdmin" BOOLEAN NOT NULL DEFAULT false,
    "email" TEXT,
    "photoUrl" TEXT,
    "loginEmail" TEXT,
    "passwordHash" TEXT,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomerProfile" (
    "mobile" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "CustomerProfile_pkey" PRIMARY KEY ("mobile")
);

-- CreateTable
CREATE TABLE "EventInterest" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventInterest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLayout" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "canvasWidth" INTEGER NOT NULL DEFAULT 1200,
    "canvasHeight" INTEGER NOT NULL DEFAULT 800,
    "gridEnabled" BOOLEAN NOT NULL DEFAULT true,
    "snapToGrid" BOOLEAN NOT NULL DEFAULT true,
    "gridSize" INTEGER NOT NULL DEFAULT 20,
    "canvasSettings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventLayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLayoutElement" (
    "id" TEXT NOT NULL,
    "layoutId" TEXT NOT NULL,
    "elementType" TEXT NOT NULL,
    "shapeType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "zIndex" INTEGER NOT NULL DEFAULT 0,
    "ticketTypeId" TEXT,
    "gateId" TEXT,
    "markerKind" TEXT,
    "points" JSONB,
    "displaySettings" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventLayoutElement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventPhoto" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventRegistration" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "age" INTEGER,
    "customFields" JSONB,
    "uniqueCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "checkedInAt" TIMESTAMP(3),
    "checkedInByStaffId" TEXT,
    "checkedInByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "corporateEmail" TEXT,
    "linkedinUrl" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedByStaffId" TEXT,
    "approvedByName" TEXT,
    "publicToken" TEXT NOT NULL,

    CONSTRAINT "EventRegistration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaceConsent" (
    "id" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "consentText" TEXT NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "FaceConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaceMatch" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fotoowlRequestId" INTEGER NOT NULL,
    "fotoowlRequestKey" TEXT NOT NULL,
    "cachedImages" JSONB,
    "fetchedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FaceMatch_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "LuckyDraw" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "drawAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "prizes" JSONB,
    "verifiedOnly" BOOLEAN NOT NULL DEFAULT false,
    "drawnAt" TIMESTAMP(3),
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "theme" JSONB,

    CONSTRAINT "LuckyDraw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LuckyDrawWinner" (
    "id" TEXT NOT NULL,
    "drawId" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "prizeId" TEXT NOT NULL,
    "prizeTitle" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LuckyDrawWinner_pkey" PRIMARY KEY ("id")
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
    "grossListedPaise" INTEGER NOT NULL DEFAULT 0,
    "discountPaise" INTEGER NOT NULL DEFAULT 0,
    "taxableValuePaise" INTEGER NOT NULL DEFAULT 0,
    "cgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "sgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "cgstAmountPaise" INTEGER NOT NULL DEFAULT 0,
    "sgstAmountPaise" INTEGER NOT NULL DEFAULT 0,
    "totalPaise" INTEGER NOT NULL DEFAULT 0,
    "gstApplied" BOOLEAN NOT NULL DEFAULT false,
    "priceIncludedGst" BOOLEAN NOT NULL DEFAULT false,
    "hsnSacCode" TEXT,
    "placeOfSupplyCode" TEXT,
    "placeOfSupplyName" TEXT,
    "sellerGstin" TEXT,
    "invoiceNumber" TEXT,
    "invoiceSeq" INTEGER,
    "invoicedAt" TIMESTAMP(3),
    "couponId" TEXT,
    "couponCode" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "cancelledByRole" TEXT,
    "refundInitiatedPaise" INTEGER,
    "razorpayRefundId" TEXT,
    "publicToken" TEXT NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "logoUrl" TEXT,
    "contactName" TEXT,
    "contactMobile" TEXT,
    "contactEmail" TEXT,
    "businessAddress" TEXT,
    "city" TEXT,
    "state" TEXT,
    "pincode" TEXT,
    "website" TEXT,
    "gstApplicable" BOOLEAN NOT NULL DEFAULT false,
    "gstin" TEXT,
    "gstLegalName" TEXT,
    "gstRegisteredAddress" TEXT,
    "gstState" TEXT,
    "gstStateCode" TEXT,
    "instagramUrl" TEXT,
    "facebookUrl" TEXT,
    "youtubeUrl" TEXT,
    "supportEmail" TEXT,
    "supportMobile" TEXT,
    "defaultTermsAndConditions" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "companySetupCompletedAt" TIMESTAMP(3),

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Participant" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Participant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhoneOtp" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "purpose" TEXT NOT NULL DEFAULT 'customer_login',

    CONSTRAINT "PhoneOtp_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "optionA" TEXT NOT NULL,
    "optionB" TEXT NOT NULL,
    "optionC" TEXT NOT NULL,
    "optionD" TEXT NOT NULL,
    "correct" TEXT NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INITIATED',
    "originalAmountPaise" INTEGER NOT NULL,
    "deductionPaise" INTEGER NOT NULL,
    "refundAmountPaise" INTEGER NOT NULL,
    "razorpayPaymentId" TEXT,
    "razorpayRefundId" TEXT,
    "requestedByRole" TEXT NOT NULL,
    "requestedByName" TEXT,
    "reasonNote" TEXT,
    "failureReason" TEXT,
    "failureGatewayError" JSONB,
    "attemptedAt" TIMESTAMP(3),
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegistrationForm" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "config" JSONB,
    "organizationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RegistrationForm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RegistrationFormSubmission" (
    "id" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "otpVerified" BOOLEAN NOT NULL DEFAULT false,
    "values" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RegistrationFormSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardClaim" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "uniqueCode" TEXT NOT NULL,
    "rewardLabel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "redeemedAt" TIMESTAMP(3),
    "redeemedByStaffId" TEXT,
    "redeemedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "facebookUrl" TEXT,
    "twitterUrl" TEXT,
    "instagramUrl" TEXT,
    "youtubeUrl" TEXT,
    "linkedinUrl" TEXT,
    "websiteUrl" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "aboutContent" TEXT,
    "contactContent" TEXT,
    "privacyContent" TEXT,
    "refundPolicyContent" TEXT,
    "cancellationPolicyContent" TEXT,
    "gstEnabled" BOOLEAN NOT NULL DEFAULT false,
    "gstin" TEXT,
    "gstLegalName" TEXT,
    "invoicePrefix" TEXT,
    "invoiceSequence" INTEGER NOT NULL DEFAULT 0,
    "refundGatewayFeeBp" INTEGER NOT NULL DEFAULT 0,
    "activityFormConfig" JSONB,
    "termsContent" TEXT,

    CONSTRAINT "SiteSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StaffAssignment" (
    "id" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffAssignment_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "StaffUser" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "mobile" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STAFF',
    "organizationId" TEXT,
    "permissions" JSONB,
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StaffUser_pkey" PRIMARY KEY ("id")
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
CREATE TABLE "TicketType" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "showUpcomingPhasePricing" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "gstEnabled" BOOLEAN NOT NULL DEFAULT false,
    "cgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "sgstRateBp" INTEGER NOT NULL DEFAULT 0,
    "priceIncludesGst" BOOLEAN NOT NULL DEFAULT true,
    "hsnSacCode" TEXT,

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
CREATE TABLE "WalkIn" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "notes" TEXT,
    "collectedByStaffId" TEXT,
    "collectedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "customFields" JSONB,

    CONSTRAINT "WalkIn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WheelDisplaySession" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "connectedAt" TIMESTAMP(3),
    "currentAttemptId" TEXT,
    "spinSegmentIndex" INTEGER,
    "spinRewardWon" TEXT,
    "spinStartedAt" TIMESTAMP(3),
    "spinDurationMs" INTEGER,
    "resultShownAt" TIMESTAMP(3),
    "label" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "joinToken" TEXT NOT NULL,

    CONSTRAINT "WheelDisplaySession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_temp_staff" (
    "id" TEXT NOT NULL,
    "data" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "support_temp_staff_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Admin_email_key" ON "Admin"("email" ASC);

-- CreateIndex
CREATE INDEX "Advertisement_placement_active_order_idx" ON "Advertisement"("placement" ASC, "active" ASC, "order" ASC);

-- CreateIndex
CREATE INDEX "AnalyticsEvent_campaignId_eventType_createdAt_idx" ON "AnalyticsEvent"("campaignId" ASC, "eventType" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "AnalyticsEvent_campaignId_sessionId_idx" ON "AnalyticsEvent"("campaignId" ASC, "sessionId" ASC);

-- CreateIndex
CREATE INDEX "AnalyticsEvent_trackingLinkId_idx" ON "AnalyticsEvent"("trackingLinkId" ASC);

-- CreateIndex
CREATE INDEX "AnalyticsSession_campaignId_createdAt_idx" ON "AnalyticsSession"("campaignId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsSession_campaignId_sessionId_key" ON "AnalyticsSession"("campaignId" ASC, "sessionId" ASC);

-- CreateIndex
CREATE INDEX "Attempt_campaignId_idx" ON "Attempt"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "Attempt_campaignId_score_idx" ON "Attempt"("campaignId" ASC, "score" ASC);

-- CreateIndex
CREATE INDEX "Attempt_displaySessionId_idx" ON "Attempt"("displaySessionId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_participantId_key" ON "Attempt"("participantId" ASC);

-- CreateIndex
CREATE INDEX "AuditLog_campaignId_createdAt_idx" ON "AuditLog"("campaignId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType" ASC, "entityId" ASC);

-- CreateIndex
CREATE INDEX "Campaign_approvalStatus_idx" ON "Campaign"("approvalStatus" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Campaign_code_key" ON "Campaign"("code" ASC);

-- CreateIndex
CREATE INDEX "Campaign_organizationId_approvalStatus_idx" ON "Campaign"("organizationId" ASC, "approvalStatus" ASC);

-- CreateIndex
CREATE INDEX "Campaign_organizationId_idx" ON "Campaign"("organizationId" ASC);

-- CreateIndex
CREATE INDEX "Campaign_standaloneActivity_idx" ON "Campaign"("standaloneActivity" ASC);

-- CreateIndex
CREATE INDEX "Campaign_status_idx" ON "Campaign"("status" ASC);

-- CreateIndex
CREATE INDEX "Campaign_submittedByStaffId_idx" ON "Campaign"("submittedByStaffId" ASC);

-- CreateIndex
CREATE INDEX "CompanyContact_mobile_idx" ON "CompanyContact"("mobile" ASC);

-- CreateIndex
CREATE INDEX "Coupon_campaignId_active_idx" ON "Coupon"("campaignId" ASC, "active" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_campaignId_code_key" ON "Coupon"("campaignId" ASC, "code" ASC);

-- CreateIndex
CREATE INDEX "Coupon_createdByStaffId_idx" ON "Coupon"("createdByStaffId" ASC);

-- CreateIndex
CREATE INDEX "CouponRedemption_campaignId_status_idx" ON "CouponRedemption"("campaignId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "CouponRedemption_couponId_buyerMobile_status_idx" ON "CouponRedemption"("couponId" ASC, "buyerMobile" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "CouponRedemption_couponId_status_idx" ON "CouponRedemption"("couponId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "CouponRedemption_customerId_idx" ON "CouponRedemption"("customerId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "CouponRedemption_orderId_key" ON "CouponRedemption"("orderId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "CouponTicketPhase_couponId_ticketPhaseId_key" ON "CouponTicketPhase"("couponId" ASC, "ticketPhaseId" ASC);

-- CreateIndex
CREATE INDEX "CouponTicketPhase_ticketPhaseId_idx" ON "CouponTicketPhase"("ticketPhaseId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "CouponTicketType_couponId_ticketTypeId_key" ON "CouponTicketType"("couponId" ASC, "ticketTypeId" ASC);

-- CreateIndex
CREATE INDEX "CouponTicketType_ticketTypeId_idx" ON "CouponTicketType"("ticketTypeId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_loginEmail_key" ON "Customer"("loginEmail" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_mobile_key" ON "Customer"("mobile" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventInterest_campaignId_deviceId_key" ON "EventInterest"("campaignId" ASC, "deviceId" ASC);

-- CreateIndex
CREATE INDEX "EventInterest_campaignId_idx" ON "EventInterest"("campaignId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventLayout_campaignId_key" ON "EventLayout"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "EventLayoutElement_gateId_idx" ON "EventLayoutElement"("gateId" ASC);

-- CreateIndex
CREATE INDEX "EventLayoutElement_layoutId_idx" ON "EventLayoutElement"("layoutId" ASC);

-- CreateIndex
CREATE INDEX "EventLayoutElement_ticketTypeId_idx" ON "EventLayoutElement"("ticketTypeId" ASC);

-- CreateIndex
CREATE INDEX "EventPhoto_campaignId_idx" ON "EventPhoto"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "EventRegistration_approvedByStaffId_idx" ON "EventRegistration"("approvedByStaffId" ASC);

-- CreateIndex
CREATE INDEX "EventRegistration_campaignId_idx" ON "EventRegistration"("campaignId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_campaignId_mobile_key" ON "EventRegistration"("campaignId" ASC, "mobile" ASC);

-- CreateIndex
CREATE INDEX "EventRegistration_campaignId_status_idx" ON "EventRegistration"("campaignId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "EventRegistration_checkedInByStaffId_idx" ON "EventRegistration"("checkedInByStaffId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_publicToken_key" ON "EventRegistration"("publicToken" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "EventRegistration_uniqueCode_key" ON "EventRegistration"("uniqueCode" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "FaceConsent_mobile_key" ON "FaceConsent"("mobile" ASC);

-- CreateIndex
CREATE INDEX "FaceConsent_revokedAt_idx" ON "FaceConsent"("revokedAt" ASC);

-- CreateIndex
CREATE INDEX "FaceMatch_campaignId_idx" ON "FaceMatch"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "FaceMatch_expiresAt_idx" ON "FaceMatch"("expiresAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "FaceMatch_ticketId_key" ON "FaceMatch"("ticketId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Gate_campaignId_code_key" ON "Gate"("campaignId" ASC, "code" ASC);

-- CreateIndex
CREATE INDEX "Gate_campaignId_idx" ON "Gate"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "GroupTicketPackage_ticketPhaseId_idx" ON "GroupTicketPackage"("ticketPhaseId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "LuckyDraw_code_key" ON "LuckyDraw"("code" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "LuckyDraw_formId_key" ON "LuckyDraw"("formId" ASC);

-- CreateIndex
CREATE INDEX "LuckyDraw_organizationId_idx" ON "LuckyDraw"("organizationId" ASC);

-- CreateIndex
CREATE INDEX "LuckyDraw_status_idx" ON "LuckyDraw"("status" ASC);

-- CreateIndex
CREATE INDEX "LuckyDrawWinner_drawId_idx" ON "LuckyDrawWinner"("drawId" ASC);

-- CreateIndex
CREATE INDEX "Order_campaignId_status_idx" ON "Order"("campaignId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "Order_campaignId_status_paidAt_idx" ON "Order"("campaignId" ASC, "status" ASC, "paidAt" ASC);

-- CreateIndex
CREATE INDEX "Order_couponId_idx" ON "Order"("couponId" ASC);

-- CreateIndex
CREATE INDEX "Order_customerId_idx" ON "Order"("customerId" ASC);

-- CreateIndex
CREATE INDEX "Order_eventRegistrationId_idx" ON "Order"("eventRegistrationId" ASC);

-- CreateIndex
CREATE INDEX "Order_groupTicketPackageId_idx" ON "Order"("groupTicketPackageId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Order_invoiceNumber_key" ON "Order"("invoiceNumber" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Order_publicToken_key" ON "Order"("publicToken" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Order_razorpayOrderId_key" ON "Order"("razorpayOrderId" ASC);

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "Order_ticketPhaseId_idx" ON "Order"("ticketPhaseId" ASC);

-- CreateIndex
CREATE INDEX "Order_trackingLinkId_idx" ON "Order"("trackingLinkId" ASC);

-- CreateIndex
CREATE INDEX "Organization_status_idx" ON "Organization"("status" ASC);

-- CreateIndex
CREATE INDEX "Participant_campaignId_idx" ON "Participant"("campaignId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Participant_campaignId_mobile_key" ON "Participant"("campaignId" ASC, "mobile" ASC);

-- CreateIndex
CREATE INDEX "PhoneOtp_phone_createdAt_idx" ON "PhoneOtp"("phone" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "Question_campaignId_idx" ON "Question"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "Refund_campaignId_idx" ON "Refund"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "Refund_orderId_idx" ON "Refund"("orderId" ASC);

-- CreateIndex
CREATE INDEX "Refund_reason_idx" ON "Refund"("reason" ASC);

-- CreateIndex
CREATE INDEX "Refund_status_idx" ON "Refund"("status" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "RegistrationForm_code_key" ON "RegistrationForm"("code" ASC);

-- CreateIndex
CREATE INDEX "RegistrationForm_organizationId_idx" ON "RegistrationForm"("organizationId" ASC);

-- CreateIndex
CREATE INDEX "RegistrationFormSubmission_formId_createdAt_idx" ON "RegistrationFormSubmission"("formId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "RegistrationFormSubmission_formId_idx" ON "RegistrationFormSubmission"("formId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "RewardClaim_attemptId_key" ON "RewardClaim"("attemptId" ASC);

-- CreateIndex
CREATE INDEX "RewardClaim_campaignId_idx" ON "RewardClaim"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "RewardClaim_campaignId_status_idx" ON "RewardClaim"("campaignId" ASC, "status" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "RewardClaim_uniqueCode_key" ON "RewardClaim"("uniqueCode" ASC);

-- CreateIndex
CREATE INDEX "StaffAssignment_campaignId_idx" ON "StaffAssignment"("campaignId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "StaffAssignment_staffId_campaignId_key" ON "StaffAssignment"("staffId" ASC, "campaignId" ASC);

-- CreateIndex
CREATE INDEX "StaffGateAssignment_gateId_idx" ON "StaffGateAssignment"("gateId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "StaffGateAssignment_staffId_gateId_key" ON "StaffGateAssignment"("staffId" ASC, "gateId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_mobile_key" ON "StaffUser"("mobile" ASC);

-- CreateIndex
CREATE INDEX "StaffUser_organizationId_idx" ON "StaffUser"("organizationId" ASC);

-- CreateIndex
CREATE INDEX "Ticket_campaignId_idx" ON "Ticket"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "Ticket_campaignId_status_idx" ON "Ticket"("campaignId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "Ticket_checkedInByStaffId_idx" ON "Ticket"("checkedInByStaffId" ASC);

-- CreateIndex
CREATE INDEX "Ticket_gateId_idx" ON "Ticket"("gateId" ASC);

-- CreateIndex
CREATE INDEX "Ticket_orderId_idx" ON "Ticket"("orderId" ASC);

-- CreateIndex
CREATE INDEX "Ticket_ticketPhaseId_idx" ON "Ticket"("ticketPhaseId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Ticket_uniqueCode_key" ON "Ticket"("uniqueCode" ASC);

-- CreateIndex
CREATE INDEX "TicketInventoryReservation_expiresAt_idx" ON "TicketInventoryReservation"("expiresAt" ASC);

-- CreateIndex
CREATE INDEX "TicketInventoryReservation_groupTicketPackageId_idx" ON "TicketInventoryReservation"("groupTicketPackageId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "TicketInventoryReservation_orderId_key" ON "TicketInventoryReservation"("orderId" ASC);

-- CreateIndex
CREATE INDEX "TicketInventoryReservation_ticketPhaseId_status_idx" ON "TicketInventoryReservation"("ticketPhaseId" ASC, "status" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "TicketPhase_ticketTypeId_sequence_key" ON "TicketPhase"("ticketTypeId" ASC, "sequence" ASC);

-- CreateIndex
CREATE INDEX "TicketPhase_ticketTypeId_status_idx" ON "TicketPhase"("ticketTypeId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "TicketType_campaignId_idx" ON "TicketType"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "TicketTypeGate_gateId_idx" ON "TicketTypeGate"("gateId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "TicketTypeGate_ticketTypeId_gateId_key" ON "TicketTypeGate"("ticketTypeId" ASC, "gateId" ASC);

-- CreateIndex
CREATE INDEX "TrackingLink_campaignId_idx" ON "TrackingLink"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "TrackingLink_createdByStaffId_idx" ON "TrackingLink"("createdByStaffId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "TrackingLink_slug_key" ON "TrackingLink"("slug" ASC);

-- CreateIndex
CREATE INDEX "WalkIn_campaignId_idx" ON "WalkIn"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "WalkIn_collectedByStaffId_idx" ON "WalkIn"("collectedByStaffId" ASC);

-- CreateIndex
CREATE INDEX "WheelDisplaySession_campaignId_idx" ON "WheelDisplaySession"("campaignId" ASC);

-- CreateIndex
CREATE INDEX "WheelDisplaySession_campaignId_status_idx" ON "WheelDisplaySession"("campaignId" ASC, "status" ASC);

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsEvent" ADD CONSTRAINT "AnalyticsEvent_trackingLinkId_fkey" FOREIGN KEY ("trackingLinkId") REFERENCES "TrackingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsSession" ADD CONSTRAINT "AnalyticsSession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_displaySessionId_fkey" FOREIGN KEY ("displaySessionId") REFERENCES "WheelDisplaySession"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "Participant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Campaign" ADD CONSTRAINT "Campaign_submittedByStaffId_fkey" FOREIGN KEY ("submittedByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponTicketPhase" ADD CONSTRAINT "CouponTicketPhase_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponTicketPhase" ADD CONSTRAINT "CouponTicketPhase_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponTicketType" ADD CONSTRAINT "CouponTicketType_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponTicketType" ADD CONSTRAINT "CouponTicketType_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventInterest" ADD CONSTRAINT "EventInterest_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLayout" ADD CONSTRAINT "EventLayout_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLayoutElement" ADD CONSTRAINT "EventLayoutElement_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLayoutElement" ADD CONSTRAINT "EventLayoutElement_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "EventLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLayoutElement" ADD CONSTRAINT "EventLayoutElement_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventPhoto" ADD CONSTRAINT "EventPhoto_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_approvedByStaffId_fkey" FOREIGN KEY ("approvedByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventRegistration" ADD CONSTRAINT "EventRegistration_checkedInByStaffId_fkey" FOREIGN KEY ("checkedInByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceMatch" ADD CONSTRAINT "FaceMatch_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceMatch" ADD CONSTRAINT "FaceMatch_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Gate" ADD CONSTRAINT "Gate_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupTicketPackage" ADD CONSTRAINT "GroupTicketPackage_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LuckyDraw" ADD CONSTRAINT "LuckyDraw_formId_fkey" FOREIGN KEY ("formId") REFERENCES "RegistrationForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LuckyDraw" ADD CONSTRAINT "LuckyDraw_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "LuckyDraw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_eventRegistrationId_fkey" FOREIGN KEY ("eventRegistrationId") REFERENCES "EventRegistration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_groupTicketPackageId_fkey" FOREIGN KEY ("groupTicketPackageId") REFERENCES "GroupTicketPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_trackingLinkId_fkey" FOREIGN KEY ("trackingLinkId") REFERENCES "TrackingLink"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Participant" ADD CONSTRAINT "Participant_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationForm" ADD CONSTRAINT "RegistrationForm_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RegistrationFormSubmission" ADD CONSTRAINT "RegistrationFormSubmission_formId_fkey" FOREIGN KEY ("formId") REFERENCES "RegistrationForm"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardClaim" ADD CONSTRAINT "RewardClaim_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardClaim" ADD CONSTRAINT "RewardClaim_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffAssignment" ADD CONSTRAINT "StaffAssignment_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffGateAssignment" ADD CONSTRAINT "StaffGateAssignment_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffGateAssignment" ADD CONSTRAINT "StaffGateAssignment_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "StaffUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffUser" ADD CONSTRAINT "StaffUser_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_checkedInByStaffId_fkey" FOREIGN KEY ("checkedInByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_groupTicketPackageId_fkey" FOREIGN KEY ("groupTicketPackageId") REFERENCES "GroupTicketPackage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketInventoryReservation" ADD CONSTRAINT "TicketInventoryReservation_ticketPhaseId_fkey" FOREIGN KEY ("ticketPhaseId") REFERENCES "TicketPhase"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketPhase" ADD CONSTRAINT "TicketPhase_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketType" ADD CONSTRAINT "TicketType_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTypeGate" ADD CONSTRAINT "TicketTypeGate_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "Gate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TicketTypeGate" ADD CONSTRAINT "TicketTypeGate_ticketTypeId_fkey" FOREIGN KEY ("ticketTypeId") REFERENCES "TicketType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLink" ADD CONSTRAINT "TrackingLink_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingLink" ADD CONSTRAINT "TrackingLink_createdByStaffId_fkey" FOREIGN KEY ("createdByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkIn" ADD CONSTRAINT "WalkIn_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalkIn" ADD CONSTRAINT "WalkIn_collectedByStaffId_fkey" FOREIGN KEY ("collectedByStaffId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WheelDisplaySession" ADD CONSTRAINT "WheelDisplaySession_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;
