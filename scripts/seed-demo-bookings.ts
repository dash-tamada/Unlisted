import crypto from "crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Demo customers and bookings for the DEMO events from seed-demo-events.ts.
 *
 * The admin dashboard, Master Data, event Registrations tabs and revenue
 * figures are all empty on a fresh database, which makes them impossible to
 * judge. This fills them with a believable spread: ~40 customers, paid and
 * failed orders with individual tickets (some already checked in), and
 * check-in-only registrations for the demo events that have already ended.
 *
 * Everything it creates is tagged with the email domain below, so it can be
 * found and removed in one go without touching real data:
 *
 *   npm run seed:demo-bookings             # create or refresh
 *   npm run seed:demo-bookings -- --remove # delete every demo booking/customer
 *
 * Run `npm run seed:demo` first — this only books against DEMO events.
 * Re-running removes the previous demo bookings first, so it never piles up.
 * Nothing is sent: no SMS, WhatsApp or email goes out from this script.
 */

const DEMO_EMAIL_DOMAIN = "demo.unlistedd.com";
const EVENT_CODE_PREFIX = "DEMO";

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

const PEOPLE = [
  "Aarav Reddy", "Ananya Rao", "Vihaan Sharma", "Diya Naidu", "Arjun Varma",
  "Ishita Kapoor", "Rohan Gupta", "Meera Iyer", "Karthik Chowdary", "Sanya Mehta",
  "Aditya Kumar", "Priya Menon", "Nikhil Jain", "Tanvi Desai", "Siddharth Rao",
  "Kavya Reddy", "Rahul Verma", "Aisha Khan", "Varun Shetty", "Sneha Pillai",
  "Harsha Vardhan", "Pooja Bhat", "Manish Agarwal", "Riya Sen", "Akhil Goud",
  "Nandini Rao", "Yash Malhotra", "Lakshmi Prasanna", "Vikram Singh", "Shreya Ghosh",
  "Abhinav Kulkarni", "Divya Nair", "Sai Teja", "Zara Hussain", "Pranav Joshi",
  "Neha Saxena", "Ravi Teja", "Anjali Mishra", "Kunal Bose", "Swathi Reddy",
];

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // same set as lib/event-code.ts

/** Small seeded PRNG so a re-run produces the same spread of bookings. */
function makeRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = makeRandom(20261214);
const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const chance = (p: number) => rand() < p;

function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function code(length = 8): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[crypto.randomInt(0, ALPHABET.length)];
  return out;
}

function emailFor(name: string): string {
  return `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${DEMO_EMAIL_DOMAIN}`;
}

async function remove(): Promise<void> {
  const domain = `@${DEMO_EMAIL_DOMAIN}`;
  const orders = await prisma.order.findMany({
    where: { buyerEmail: { endsWith: domain } },
    select: { id: true, ticketPhaseId: true },
  });
  const orderIds = orders.map((o) => o.id);
  const phaseIds = Array.from(new Set(orders.map((o) => o.ticketPhaseId)));

  const tickets = await prisma.ticket.deleteMany({ where: { orderId: { in: orderIds } } });
  const deletedOrders = await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  const registrations = await prisma.eventRegistration.deleteMany({ where: { corporateEmail: { endsWith: domain } } });
  const customers = await prisma.customer.deleteMany({ where: { email: { endsWith: domain } } });

  // Put each phase's sold counter back to what its remaining (real) paid
  // orders account for, so removing the demo doesn't leave seats "sold".
  for (const phaseId of phaseIds) {
    const paid = await prisma.order.aggregate({
      where: { ticketPhaseId: phaseId, status: "PAID" },
      _sum: { quantity: true },
    });
    await prisma.ticketPhase.update({ where: { id: phaseId }, data: { soldCount: paid._sum.quantity ?? 0 } });
  }

  console.log(
    `Removed ${customers.count} demo customer(s), ${deletedOrders.count} order(s), ${tickets.count} ticket(s), ${registrations.count} registration(s).`
  );
}

async function seed(): Promise<void> {
  const now = Date.now();

  const events = await prisma.campaign.findMany({
    where: { code: { startsWith: EVENT_CODE_PREFIX } },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      startDate: true,
      endDate: true,
      ticketTypes: {
        where: { active: true },
        select: { name: true, phases: { orderBy: { sequence: "asc" }, take: 1, select: { id: true, price: true, maxPerOrder: true } } },
      },
    },
  });
  if (events.length === 0) {
    console.log("No DEMO events found. Run `npm run seed:demo` first.");
    return;
  }

  // Start clean so a re-run refreshes instead of duplicating.
  await remove();

  console.log(`Creating ${PEOPLE.length} demo customers...`);
  const customers = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    const name = PEOPLE[i];
    customers.push(
      await prisma.customer.create({
        data: {
          name,
          email: emailFor(name),
          // A fixed, obviously sequential block so demo rows are easy to spot
          // in admin lists. Nothing in this script ever messages them.
          mobile: `+91900000${String(1000 + i).padStart(4, "0")}`,
          createdAt: new Date(now - between(20, 90) * DAY),
        },
      })
    );
  }

  let orderCount = 0;
  let ticketCount = 0;
  let checkedIn = 0;
  let registrationCount = 0;
  let revenue = 0;

  for (const event of events) {
    const startMs = event.startDate?.getTime() ?? now;
    const started = startMs <= now;
    const phases = event.ticketTypes.flatMap((t) => t.phases.map((p) => ({ ...p, typeName: t.name })));
    const buyers = shuffled(customers).slice(0, phases.length > 0 ? between(7, 14) : between(8, 15));
    let eventOrders = 0;

    for (const buyer of buyers) {
      // Booked some time in the fortnight before the event (or before now,
      // for events that haven't started yet).
      const latest = Math.min(now, startMs) - 30 * MINUTE;
      const createdAt = new Date(latest - between(0, 14 * 24 * 60) * MINUTE);

      if (phases.length === 0) {
        // Finished event with no ticket types left: a plain registration that
        // was scanned at the door.
        await prisma.eventRegistration.create({
          data: {
            campaignId: event.id,
            fullName: buyer.name!,
            mobile: buyer.mobile!,
            corporateEmail: buyer.email,
            attendeeCount: between(1, 2),
            uniqueCode: code(),
            status: "CHECKED_IN",
            approvedAt: createdAt,
            approvedByName: "Auto-approved",
            checkedInAt: new Date(startMs + between(5, 90) * MINUTE),
            checkedInByName: "Gate staff (demo)",
            createdAt,
          },
        });
        registrationCount++;
        continue;
      }

      // Mostly the cheaper tier, sometimes VIP.
      const phase = phases.length > 1 && chance(0.3) ? phases[1] : phases[0];
      const quantity = Math.min(between(1, chance(0.25) ? 4 : 2), phase.maxPerOrder ?? 4);
      const failed = phase.price > 0 && chance(0.12);
      const totalRupees = phase.price * quantity;
      const totalPaise = totalRupees * 100;
      const willCheckIn = !failed && started;

      const registration = await prisma.eventRegistration.create({
        data: {
          campaignId: event.id,
          fullName: buyer.name!,
          mobile: buyer.mobile!,
          corporateEmail: buyer.email,
          attendeeCount: quantity,
          uniqueCode: code(),
          status: willCheckIn ? "CHECKED_IN" : "APPROVED",
          approvedAt: createdAt,
          approvedByName: "Auto-approved",
          checkedInAt: willCheckIn ? new Date(startMs + between(5, 60) * MINUTE) : null,
          checkedInByName: willCheckIn ? "Gate staff (demo)" : null,
          createdAt,
        },
      });
      registrationCount++;

      const order = await prisma.order.create({
        data: {
          campaignId: event.id,
          ticketPhaseId: phase.id,
          eventRegistrationId: registration.id,
          customerId: buyer.id,
          buyerName: buyer.name!,
          buyerMobile: buyer.mobile!,
          buyerEmail: buyer.email,
          quantity,
          unitPrice: phase.price,
          subtotal: totalRupees,
          taxAmount: 0,
          totalAmount: totalRupees,
          grossListedPaise: totalPaise,
          taxableValuePaise: totalPaise,
          totalPaise,
          status: failed ? "FAILED" : "PAID",
          paymentFailureReason: failed ? "Payment declined by bank (demo)" : null,
          razorpayOrderId: failed || totalPaise === 0 ? null : `order_DEMO${code(12)}`,
          razorpayPaymentId: failed || totalPaise === 0 ? null : `pay_DEMO${code(12)}`,
          createdAt,
          paidAt: failed ? null : new Date(createdAt.getTime() + between(1, 4) * MINUTE),
        },
      });
      orderCount++;
      eventOrders++;
      if (failed) continue;

      revenue += totalRupees;
      for (let i = 0; i < quantity; i++) {
        const scanned = willCheckIn && chance(0.85);
        await prisma.ticket.create({
          data: {
            orderId: order.id,
            campaignId: event.id,
            ticketPhaseId: phase.id,
            uniqueCode: code(),
            status: scanned ? "CHECKED_IN" : "VALID",
            checkedInAt: scanned ? new Date(startMs + between(5, 60) * MINUTE) : null,
            checkedInByName: scanned ? "Gate staff (demo)" : null,
            createdAt: order.paidAt ?? createdAt,
          },
        });
        ticketCount++;
        if (scanned) checkedIn++;
      }
      await prisma.ticketPhase.update({ where: { id: phase.id }, data: { soldCount: { increment: quantity } } });
    }

    console.log(
      `  ${event.code}  ${event.name.padEnd(22)} ${phases.length > 0 ? `${eventOrders} order(s)` : `${buyers.length} check-in(s)`}`
    );
  }

  console.log("");
  console.log(
    `Seeded ${customers.length} customers, ${orderCount} orders (${ticketCount} tickets, ${checkedIn} checked in), ` +
      `${registrationCount} registrations, ₹${revenue.toLocaleString("en-IN")} in demo revenue.`
  );
  console.log("Remove them:  npm run seed:demo-bookings -- --remove");
}

async function main() {
  if (process.argv.includes("--remove")) {
    await remove();
    return;
  }
  await seed();
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
