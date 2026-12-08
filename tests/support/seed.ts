import { store } from "./fake-prisma";

const now = new Date();
const future = new Date(Date.now() + 30 * 86400000);

export const IDS = {
  orgA: "org_aaaa",
  orgB: "org_bbbb",
  campA: "camp_aaaa",
  campB: "camp_bbbb",
  campPlatform: "camp_plat",
  orderB: "order_bbbb",
  regB: "reg_bbbb",
  gateB: "gate_bbbb",
  ttB: "tt_bbbb",
  phaseB: "phase_bbbb",
  formA: "form_aaaa",
  formB: "form_bbbb",
  drawB: "draw_bbbb",
  couponB: "coupon_bbbb",
  ticketB: "ticket_bbbb",
};

export function seed() {
  for (const k of Object.keys(store)) delete store[k];

  store.organization = [
    { id: IDS.orgA, companyName: "Partner A Pvt Ltd", status: "ACTIVE", contactEmail: "a@test.local", createdAt: now, updatedAt: now },
    { id: IDS.orgB, companyName: "Partner B Pvt Ltd", status: "ACTIVE", contactEmail: "b@test.local", createdAt: now, updatedAt: now },
  ];

  store.admin = [{ id: "admin_1", email: "admin@test.local", passwordHash: "$2a$10$notarealhash", name: "Platform Admin" }];

  store.customer = [
    { id: "cust_admin", mobile: "+919000000099", name: "Admin via customer", isAdmin: true, sessionVersion: 0, createdAt: now },
    { id: "cust_plain", mobile: "+919000000098", name: "Plain Customer", isAdmin: false, sessionVersion: 0, createdAt: now },
  ];

  store.staffUser = [
    { id: "su_partnerA", name: "Partner A Owner", mobile: "+919000000001", role: "EVENT_PARTNER", organizationId: IDS.orgA, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_padminA", name: "Partner A Admin", mobile: "+919000000002", role: "PARTNER_ADMIN", organizationId: IDS.orgA, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_staffA", name: "Staff A", mobile: "+919000000003", role: "STAFF", organizationId: IDS.orgA, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_gateA", name: "Gate A", mobile: "+919000000004", role: "GATE_STAFF", organizationId: IDS.orgA, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_adminMobile", name: "Platform Admin (mobile)", mobile: "+919000000005", role: "ADMIN", organizationId: null, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_orphanPartner", name: "Orphan Partner", mobile: "+919000000006", role: "PARTNER_ADMIN", organizationId: null, permissions: [], sessionVersion: 0, createdAt: now },
    { id: "su_partnerB", name: "Partner B Owner", mobile: "+919000000007", role: "EVENT_PARTNER", organizationId: IDS.orgB, permissions: [], sessionVersion: 0, createdAt: now },
  ];

  const baseCampaign = {
    status: "LIVE",
    approvalStatus: "APPROVED",
    type: "EVENT",
    code: "AAAA1111",
    isActivity: false,
    deletedAt: null,
    startDate: future,
    endDate: null,
    createdAt: now,
    updatedAt: now,
    isPaid: true,
    priceAmount: 500,
    organizerName: "Org",
    venue: "Venue",
  };

  store.campaign = [
    { ...baseCampaign, id: IDS.campA, name: "Partner A Event", code: "AAAA1111", organizationId: IDS.orgA },
    { ...baseCampaign, id: IDS.campB, name: "Partner B Event", code: "BBBB2222", organizationId: IDS.orgB },
    { ...baseCampaign, id: IDS.campPlatform, name: "Platform Event", code: "PPPP3333", organizationId: null },
  ];

  store.ticketType = [{ id: IDS.ttB, campaignId: IDS.campB, name: "VIP", createdAt: now }];
  store.ticketPhase = [{ id: IDS.phaseB, ticketTypeId: IDS.ttB, name: "Early Bird", price: 500, soldCount: 0, capacity: 100, active: true, createdAt: now }];
  store.gate = [{ id: IDS.gateB, campaignId: IDS.campB, name: "Gate B1", createdAt: now }];

  store.order = [
    {
      id: IDS.orderB,
      campaignId: IDS.campB,
      ticketPhaseId: IDS.phaseB,
      buyerName: "Bob Buyer",
      buyerMobile: "+919888877777",
      buyerEmail: "bob@example.com",
      quantity: 2,
      unitPrice: 500,
      totalPaise: 100000,
      grossListedPaise: 100000,
      discountPaise: 0,
      taxableValuePaise: 100000,
      cgstRateBp: 0,
      sgstRateBp: 0,
      cgstAmountPaise: 0,
      sgstAmountPaise: 0,
      totalAmount: 1000,
      status: "PAID",
      paidAt: now,
      createdAt: now,
      couponCode: null,
      refundInitiatedPaise: 0,
      eventRegistrationId: null,
      gstApplied: false,
      priceIncludedGst: false,
    },
  ];

  store.ticket = [{ id: IDS.ticketB, campaignId: IDS.campB, orderId: IDS.orderB, ticketPhaseId: IDS.phaseB, uniqueCode: "TIX-BBBB-0001", status: "VALID", gateId: null, createdAt: now }];

  store.eventRegistration = [
    { id: IDS.regB, campaignId: IDS.campB, fullName: "Rita Registrant", mobile: "+919777766666", email: "rita@example.com", status: "APPROVED", uniqueCode: "REG-BBBB-1", createdAt: now },
  ];

  store.registrationForm = [
    { id: IDS.formA, organizationId: IDS.orgA, name: "Partner A Form", code: "FRMA", createdAt: now, active: true },
    { id: IDS.formB, organizationId: IDS.orgB, name: "Partner B Form", code: "FRMB", createdAt: now, active: true },
  ];
  store.luckyDraw = [{ id: IDS.drawB, organizationId: IDS.orgB, formId: IDS.formB, name: "Partner B Draw", code: "DRWB", status: "OPEN", createdAt: now }];
  store.coupon = [{ id: IDS.couponB, campaignId: IDS.campB, code: "SAVE50", discountType: "FLAT", discountValue: 50, active: true, createdAt: now }];

  store.advertisement = [{ id: "ad_1", imageUrl: "https://x/y.png", placement: "TOP", order: 0, createdAt: now }];
  store.siteSettings = [{ id: "singleton", gstEnabled: false, gstin: null, gstLegalName: null, invoicePrefix: null, invoiceSequence: 0 }];
  store.staffAssignment = [];
  store.staffGateAssignment = [];
  store.participant = [];
  store.attempt = [];
  store.analyticsSession = [];
  store.analyticsEvent = [];
  store.walkIn = [];
  store.refund = [];
  store.eventPhoto = [];
  store.question = [];
  store.trackingLink = [];
  store.companyContact = [];
  store.registrationFormSubmission = [
    { id: "sub_aaaa", formId: IDS.formA, mobile: "+919555544444", otpVerified: true, values: { name: "Ravi Kumar" }, createdAt: now },
  ];
  store.ticketInventoryReservation = [];
  store.couponRedemption = [];
}
