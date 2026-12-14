import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Demo events for evaluating the storefront layout.
 *
 * A poster-led homepage can't be judged with two events and no artwork —
 * the rails have nothing to scroll, the hero has nothing to rotate through,
 * and every card falls back to its gradient placeholder. This fills the
 * page with a realistic spread so design decisions can be made against
 * something that looks like a live site.
 *
 * Every row is prefixed DEMO so it can be found and removed in one go:
 *
 *   npm run seed:demo            # create or refresh
 *   npm run seed:demo -- --remove  # delete every DEMO row
 *
 * Idempotent by `code`, so re-running refreshes dates rather than piling up
 * duplicates. Deliberately NOT wired into `npm run seed` — that runs on
 * deploy in some setups, and demo content appearing on a production
 * storefront by accident is exactly the kind of thing nobody notices until
 * a customer does.
 *
 * Artwork: subject-matched Unsplash photographs by default — a potter's
 * wheel for the pottery workshop, a saxophone for the jazz night, and so
 * on. Hotlinked from images.unsplash.com under the Unsplash Licence, the
 * same approach lib/vibes.ts already takes for the Browse by Vibe tiles.
 * Cropped to 3:4 with crop=entropy, so a landscape original picks its
 * busiest region instead of centring on empty sky.
 *
 * These are stand-ins for judging layout, not a substitute for commissioned
 * poster art. If any of them outlive the demo, credit the photographers the
 * way lib/vibes.ts does.
 *
 * Pass --art to use the generated SVG posters in public/demo-posters
 * instead — designed as posters, title baked in, but not photographic.
 */

const CODE_PREFIX = "DEMO";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

type Demo = {
  code: string;
  name: string;
  subtitle: string;
  category: string;
  venue: string;
  organizer: string;
  /** Basename of the generated SVG in public/demo-posters. */
  poster: string;
  /** Unsplash photo identifier, chosen to match the event's subject. */
  photoId: string;
  price: number | null;
  /** Days from now the event starts. Negative = already started. */
  startsInDays: number;
  /** How long it runs, in hours. */
  durationHours: number;
  language: string;
  ageGroup: string;
  genre: string;
  bestSuitedFor: string;
  tags: string[];
  /** Long-form copy for the About section. */
  about: string;
};

// Shared across every demo event — the sort of boilerplate a real organiser
// would set once as a house default rather than retype per event.
const HOUSE_RULES = [
  "Entry is permitted only with a valid ticket or registration QR code.",
  "Please arrive at least 15 minutes before the start time; late entry is at the venue's discretion.",
  "Tickets are non-transferable and cannot be resold.",
  "The organiser reserves the right to refuse entry without a valid ticket.",
  "Outside food and beverages are not permitted.",
  "Photography is welcome; professional recording equipment requires prior permission.",
];

const HOUSE_FAQ = [
  {
    question: "Do I need to print my ticket?",
    answer: "No. Show the QR code on your phone at the entrance and our team will scan it.",
  },
  {
    question: "Can I get a refund if I can't make it?",
    answer:
      "Cancellations are accepted up to 48 hours before the event starts. After that the ticket is non-refundable, though you're welcome to pass it to someone else by contacting us.",
  },
  {
    question: "Is there parking at the venue?",
    answer: "Most of our venues offer paid parking on site. We'd recommend a cab for evening events in the city centre.",
  },
  {
    question: "What happens if the event is cancelled?",
    answer: "You'll be notified on your registered mobile number and refunded in full to your original payment method.",
  },
];

// Categories are drawn from VIBE_LABELS (lib/vibes.ts) so these also
// populate the Browse by Vibe tiles rather than leaving them all empty.
//
// Reassigned when the vibe list was cut to Jamming / Sports / Family /
// Space. DEMO01-DEMO10 were placements of convenience so no tile led to an
// empty page — a pottery workshop under "Family" is a stretch. DEMO11
// onward were written for the categories they sit in, and three of them are
// genuine Sports events, which that tile previously had none of.
const DEMOS: Demo[] = [
  { code: "DEMO01", name: "Punchline Nights", subtitle: "Four comics, one mic, zero filter.", category: "Family", venue: "The Comedy Cellar, Jubilee Hills", organizer: "Punchline Collective", photoId: "photo-1611956425642-d5a8169abd63", poster: "comedy-night", price: 499, startsInDays: -0.1, durationHours: 4 , language: "English, Hindi", ageGroup: "18 and above", genre: "Comedy", bestSuitedFor: "Friends & date nights", tags: ["Four comics, one night","Unreserved seating","Bar open through the show"], about: "Four of the city's sharpest comics take the mic for a night of unfiltered, unscripted stand-up.\n\nNo theme, no safety net — just an hour and a half of new material being tested in front of a live room. Expect crowd work, expect the occasional bit that doesn't land, and expect the ones that do to be the best thing you hear all week.", },
  { code: "DEMO02", name: "Amplifier Sessions", subtitle: "Independent artists, live and unpolished.", category: "Jamming", venue: "Hard Rock Cafe, Banjara Hills", organizer: "Amplifier Live", photoId: "photo-1470229722913-7c0e2dbbafd3", poster: "indie-gig", price: 799, startsInDays: -0.05, durationHours: 5 , language: "English, Telugu", ageGroup: "All ages", genre: "Live Music", bestSuitedFor: "Music lovers", tags: ["Three artists back to back","Standing floor","Merch stall on site"], about: "Independent artists, live and unpolished.\n\nThree acts share the stage across the evening, playing their own material rather than covers. The room is small on purpose — close enough to hear the amp hum between songs.", },
  { code: "DEMO03", name: "The Long Table", subtitle: "A seven-course supper club, one seating only.", category: "Family", venue: "Olive Bistro, Durgam Cheruvu", organizer: "Long Table Co.", photoId: "photo-1574966739987-65e38db0f7ce", poster: "supper-club", price: 2499, startsInDays: 3, durationHours: 4 , language: "English", ageGroup: "21 and above", genre: "Supper Club", bestSuitedFor: "Couples & small groups", tags: ["Seven courses","One seating only","Wine pairing available"], about: "A seven-course supper club, served at a single long table.\n\nOne seating, one menu, no substitutions — the chef cooks what the market gave them that morning. You'll be seated next to people you haven't met, which is rather the point.", },
  { code: "DEMO04", name: "Wheel & Clay", subtitle: "Beginner pottery — everything provided.", category: "Family", venue: "The Studio, Madhapur", organizer: "Wheel & Clay Studio", photoId: "photo-1595351298020-038700609878", poster: "pottery", price: 1200, startsInDays: 5, durationHours: 3 , language: "English, Hindi", ageGroup: "12 and above", genre: "Workshop", bestSuitedFor: "Beginners & families", tags: ["All materials provided","Take your piece home","No experience needed"], about: "A beginner-friendly introduction to the potter's wheel.\n\nClay, tools, aprons and firing are all included. You'll throw two or three pieces across the session, pick the one you like best, and collect it glazed and fired about a fortnight later.", },
  { code: "DEMO05", name: "Say It Out Loud", subtitle: "Open mic for poetry, prose and everything between.", category: "Jamming", venue: "Lamakaan, Banjara Hills", organizer: "Say It Out Loud", photoId: "photo-1511671782779-c97d3d27a1d4", poster: "open-mic", price: null, startsInDays: 7, durationHours: 3 , language: "English, Telugu, Hindi", ageGroup: "All ages", genre: "Open Mic", bestSuitedFor: "Writers & listeners", tags: ["Five-minute slots","Sign up on the night","Free entry"], about: "An open mic for poetry, prose, and everything in between.\n\nSlots are five minutes and allocated on the night, first come first served. Bring something finished or something you're still arguing with — both are welcome.", },
  { code: "DEMO06", name: "Basement Frequency", subtitle: "Techno till late. Strictly 21+.", category: "Jamming", venue: "Prism Club, Gachibowli", organizer: "Frequency Nights", photoId: "photo-1470225620780-dba8ba36b745", poster: "techno", price: 1499, startsInDays: 9, durationHours: 6 , language: "English", ageGroup: "21 and above", genre: "Club Night", bestSuitedFor: "Night owls", tags: ["Resident and guest DJs","Late licence","Strictly 21+"], about: "Techno until late, in a room built for it.\n\nResidents open, guests close, and the sound system is the reason people come back. Photo ID required at the door — no exceptions.", },
  { code: "DEMO07", name: "Margins & Notes", subtitle: "A slow reading afternoon with coffee.", category: "Family", venue: "Aksharam Books, Kondapur", organizer: "Margins Reading Club", photoId: "photo-1535688391459-479d308104f8", poster: "book-club", price: null, startsInDays: 12, durationHours: 3 , language: "English", ageGroup: "All ages", genre: "Reading", bestSuitedFor: "Readers & quiet afternoons", tags: ["Bring your own book","Coffee included","Phones away"], about: "A slow reading afternoon, with coffee.\n\nBring whatever you're reading. There's no set text and no discussion to prepare for — just two hours of quiet company and a bottomless pot of filter coffee.", },
  { code: "DEMO08", name: "Rooftop After Dark", subtitle: "Live jazz quartet under the open sky.", category: "Jamming", venue: "Sky Lounge, Hitech City", organizer: "After Dark Sessions", photoId: "photo-1415201364774-f6f0bb35f28f", poster: "rooftop-jazz", price: 999, startsInDays: 16, durationHours: 4 , language: "English", ageGroup: "18 and above", genre: "Jazz", bestSuitedFor: "Date nights", tags: ["Live quartet","Rooftop seating","Cocktail menu"], about: "A live jazz quartet, under the open sky.\n\nTwo sets with a short break between. Rooftop seating is limited and allocated on arrival, so it's worth being early if you want the view as well as the music.", },
  { code: "DEMO09", name: "Old City Bites", subtitle: "A guided food walk through Charminar.", category: "Space", venue: "Charminar, Old City", organizer: "Bites Walking Tours", photoId: "photo-1613292443284-8d10ef9383fe", poster: "food-walk", price: 899, startsInDays: -14, durationHours: 4 , language: "English, Hindi, Urdu", ageGroup: "10 and above", genre: "Food Walk", bestSuitedFor: "Curious eaters", tags: ["Six tasting stops","Guided on foot","Vegetarian route available"], about: "A guided food walk through the lanes around Charminar.\n\nSix stops across roughly two kilometres, all on foot. Come hungry and wear shoes you can walk in — the best of it is down lanes a car will never fit through.", },
  { code: "DEMO10", name: "Reel Corner", subtitle: "Independent shorts, followed by a director Q&A.", category: "Space", venue: "Prasads Multiplex, Necklace Road", organizer: "Reel Corner", photoId: "photo-1517604931442-7e0c8ed2963c", poster: "film-screening", price: 350, startsInDays: -21, durationHours: 3 , language: "English, Telugu", ageGroup: "16 and above", genre: "Screening", bestSuitedFor: "Film buffs", tags: ["Four short films","Director Q&A","Reserved seating"], about: "Four independent short films, followed by a director Q&A.\n\nThe programme runs about ninety minutes, with the conversation afterwards usually running longer than anyone plans. Seats are reserved, so arrive with a few minutes to spare.", },

  // ---- Added to fill "Happening Now" and to give Sports real content ----
  // Negative startsInDays means the event is already under way, which is
  // exactly what the live rail selects on; several of these overlap right
  // now so that rail has more than a single card in it. Verified Unsplash
  // ids (a made-up id 404s; each of these returns image data).
  { code: "DEMO11", name: "Sunday Turf League", subtitle: "Five-a-side, six teams, one trophy.", category: "Sports", venue: "Kick Off Arena, Kompally", organizer: "Turf League Hyderabad", photoId: "photo-1543351611-58f69d7c1781", poster: "turf-league", price: 350, startsInDays: -0.08, durationHours: 6 , language: "English, Telugu", ageGroup: "16 and above", genre: "Football", bestSuitedFor: "Players & spectators", tags: ["Six teams","Referee provided","Spectators free"], about: "Five-a-side, six teams, one trophy.\n\nGroup stage in the morning, knockouts after lunch. Bring your own boots — everything else, including the referee and the water, is on us. Spectators are welcome and don't need a ticket.", },
  { code: "DEMO12", name: "Smash Court Doubles", subtitle: "Open badminton doubles, all levels.", category: "Sports", venue: "Rally Point, Kukatpally", organizer: "Rally Point Sports", photoId: "photo-1626224583764-f87db24ac4ea", poster: "badminton", price: 250, startsInDays: -0.02, durationHours: 5 , language: "English, Telugu, Hindi", ageGroup: "14 and above", genre: "Badminton", bestSuitedFor: "Casual & club players", tags: ["Doubles format","Racquets available","Shuttles included"], about: "Open doubles, and genuinely all levels.\n\nTurn up with a partner or get paired on the day. Matches are short so everyone plays plenty, and there are spare racquets at the desk if you'd rather travel light.", },
  { code: "DEMO13", name: "Sunrise Flow", subtitle: "Outdoor yoga by the lake, mats provided.", category: "Sports", venue: "Durgam Cheruvu Deck, Madhapur", organizer: "Sunrise Collective", photoId: "photo-1602192509154-0b900ee1f851", poster: "sunrise-yoga", price: null, startsInDays: 2, durationHours: 2 , language: "English, Hindi", ageGroup: "All ages", genre: "Yoga", bestSuitedFor: "Early risers & beginners", tags: ["Mats provided","Beginner friendly","Free entry"], about: "An hour of slow outdoor yoga as the sun comes up over the lake.\n\nMats are provided and no experience is assumed — the sequence is built so a first-timer and a regular can do the same class side by side. Chai afterwards for anyone who wants to stay.", },
  { code: "DEMO14", name: "Little Explorers Fair", subtitle: "A whole afternoon built for under-tens.", category: "Family", venue: "The Lawn, Financial District", organizer: "Little Explorers", photoId: "photo-1536331014686-7c8210a64010", poster: "kids-fair", price: 450, startsInDays: 4, durationHours: 5 , language: "English, Telugu", ageGroup: "All ages", genre: "Family Fair", bestSuitedFor: "Families with young kids", tags: ["Under-tens","Bouncy castle & games","One adult free per child"], about: "A whole afternoon built for under-tens, and designed so the adults aren't bored either.\n\nBouncy castle, craft tables, a treasure hunt across the lawn and enough shade to survive the middle of the day. One accompanying adult comes free with every child's ticket.", },
  { code: "DEMO15", name: "Terrace Sessions", subtitle: "Sundown set on an open rooftop.", category: "Jamming", venue: "Altitude, Jubilee Hills", organizer: "Terrace Sessions", photoId: "photo-1621275471769-e6aa344546d5", poster: "terrace-sessions", price: 899, startsInDays: -0.04, durationHours: 7 , language: "English", ageGroup: "21 and above", genre: "DJ Set", bestSuitedFor: "Groups & sundowners", tags: ["Open rooftop","Sundown to late","Strictly 21+"], about: "A sundown set on an open rooftop, running well past dark.\n\nTwo residents trade off across the evening — nothing too heavy early, and no announcements over the music. Photo ID at the door.", },
  { code: "DEMO16", name: "Golconda After Hours", subtitle: "A guided evening walk through the fort.", category: "Space", venue: "Golconda Fort, Ibrahim Bagh", organizer: "After Hours Walks", photoId: "photo-1470075446540-4391a96ec621", poster: "fort-walk", price: 650, startsInDays: 6, durationHours: 3 , language: "English, Hindi, Telugu", ageGroup: "10 and above", genre: "Heritage Walk", bestSuitedFor: "History & photography", tags: ["Guided on foot","Sunset timing","Comfortable shoes needed"], about: "A guided evening walk through the fort, timed to finish at sunset from the top.\n\nThe climb is roughly 380 steps and takes it slowly, with stops for the acoustics, the water system and the stories that don't make it onto the plaques. Wear shoes you can climb in.", },
];

async function remove() {
  // Ticket -> Campaign is onDelete: Restrict (a sold admission is part of the
  // financial record), so any tickets booked against a demo event — e.g. by
  // scripts/seed-demo-bookings.ts — have to go first or the delete fails.
  // Orders and registrations cascade with the campaign.
  const tickets = await prisma.ticket.deleteMany({
    where: { campaign: { code: { startsWith: CODE_PREFIX } } },
  });
  if (tickets.count > 0) console.log(`Removed ${tickets.count} ticket(s) booked on demo events.`);
  const result = await prisma.campaign.deleteMany({
    where: { code: { startsWith: CODE_PREFIX } },
  });
  console.log(`Removed ${result.count} demo event(s).`);
}

/** 3:4 portrait to match the card and hero aspect, so the browser isn't
 *  downscaling a landscape crop into a poster slot. */
function artworkFor(demo: Demo, useGeneratedArt: boolean): string {
  return useGeneratedArt
    ? `/demo-posters/${demo.poster}.svg`
    : `https://images.unsplash.com/${demo.photoId}?fm=jpg&q=80&w=900&h=1200&fit=crop&crop=entropy&auto=format`;
}

/** Wide 16:9 crop of the SAME photo, for Campaign.eventDetailBannerUrl —
 *  the event page's banner slot. Feeding it the 3:4 portrait above is what
 *  made the banner look broken: a portrait image in a wide slot either
 *  crops to a sliver or letterboxes into empty space. Same photo, different
 *  crop, so the page and the cards still visibly belong to one event. */
function bannerFor(demo: Demo, useGeneratedArt: boolean): string {
  return useGeneratedArt
    ? `/demo-posters/${demo.poster}.svg`
    : `https://images.unsplash.com/${demo.photoId}?fm=jpg&q=80&w=1600&h=900&fit=crop&crop=entropy&auto=format`;
}

/** Real ticket types, so the demo events actually exercise the booking
 *  flow instead of only looking like they would.
 *
 *  Campaign.priceAmount is informational only — it renders a "₹499" line on
 *  the card and nothing else. The storefront decides between "native ticket
 *  selection" and "plain registration form" purely on whether the campaign
 *  has TicketType rows (see RegisterFormContent's hasNativeTickets), so a
 *  demo without them can only ever show the form, whatever price is
 *  printed on it. These rows are what make Book Tickets open a real
 *  tier/quantity/coupon selection on a demo event.
 *
 *  Idempotent by skip, not by delete: a ticket type that already exists is
 *  left exactly as it is. Deleting and recreating would cascade through
 *  TicketPhase to any Order and Ticket ever placed against a demo event,
 *  which is a lot of destruction to accept in exchange for a tidier re-run.
 */
async function seedTicketTypes(campaignId: string, demo: Demo, endDate: Date) {
  const existing = await prisma.ticketType.count({ where: { campaignId } });
  if (existing > 0) return 0;

  // A free event still gets one ₹0 type. That path is worth having seeded:
  // a zero-total order is confirmed server-side without ever opening
  // Razorpay, so it's the only way to click through the whole flow end to
  // end without real payment credentials.
  const tiers =
    demo.price == null
      ? [{ name: "Entry", description: "Free entry. One ticket per person.", price: 0, allocation: 200, maxPerOrder: 4 }]
      : [
          {
            name: "General",
            description: "Standard admission.",
            price: demo.price,
            allocation: 300,
            maxPerOrder: 6,
          },
          {
            name: "VIP",
            description: "Priority entry and reserved seating.",
            // Rounded to the nearest ₹50 so the demo shows a price someone
            // might actually charge rather than ₹1,097.80.
            price: Math.round((demo.price * 2.2) / 50) * 50,
            allocation: 80,
            maxPerOrder: 4,
          },
        ];

  for (const tier of tiers) {
    await prisma.ticketType.create({
      data: {
        campaignId,
        name: tier.name,
        description: tier.description,
        active: true,
        phases: {
          create: {
            name: "Early Bird",
            sequence: 1,
            // Created ACTIVE rather than UPCOMING-and-let-it-activate: the
            // window opened in the past, so syncTicketType() would flip it
            // on the first read anyway, and seeding it already-on means the
            // very first page load shows a buyable ticket instead of
            // "Starts Soon".
            status: "ACTIVE",
            activatedAt: new Date(),
            scheduledStartAt: new Date(Date.now() - DAY),
            // Sales close when the event ENDS, not when it starts. Two of
            // these demos run today (startsInDays: -0), so closing at
            // startDate would set scheduledEndAt to roughly now — and
            // syncTicketType() would flip the phase straight to COMPLETED on
            // the very first page load, leaving a demo with ticket types
            // that still can't be bought. Selling right up to the end is
            // also just what a walk-in event does.
            scheduledEndAt: endDate,
            allocation: tier.allocation,
            price: tier.price,
            maxPerOrder: tier.maxPerOrder,
          },
        },
      },
    });
  }

  return tiers.length;
}

async function seed(useGeneratedArt: boolean) {
  const now = Date.now();

  console.log(`Writing ${DEMOS.length} demo events with ${useGeneratedArt ? "generated posters" : "Unsplash photos"}:`);

  for (const demo of DEMOS) {
    const startDate = new Date(now + demo.startsInDays * DAY);
    const endDate = new Date(startDate.getTime() + demo.durationHours * HOUR);
    const posterUrl = artworkFor(demo, useGeneratedArt);
    const bannerUrl = bannerFor(demo, useGeneratedArt);

    const data = {
      name: demo.name,
      status: "LIVE",
      // Without goLiveAt the storefront feed skips the row entirely — it
      // treats a null as "never was public". See getStorefrontCampaigns().
      goLiveAt: new Date(now - 2 * DAY),
      approvalStatus: "APPROVED",
      category: demo.category,
      subtitle: demo.subtitle,
      description: demo.about,
      eventDescription: demo.about,
      language: demo.language,
      durationLabel: `${demo.durationHours} hours`,
      ageGroup: demo.ageGroup,
      genre: demo.genre,
      bestSuitedFor: demo.bestSuitedFor,
      tags: demo.tags,
      rules: HOUSE_RULES,
      faq: HOUSE_FAQ,
      organizerName: demo.organizer,
      venue: demo.venue,
      city: "Hyderabad",
      propertyLocationName: "UNLISTEDD House",
      propertyLocationAddress: "Financial District, Hyderabad",
      eventBannerUrl: posterUrl,
      spotlightImageUrl: posterUrl,
      eventDetailBannerUrl: bannerUrl,
      startDate,
      endDate,
      isPaid: demo.price != null,
      priceAmount: demo.price,
      eventRegistrationEnabled: true,
    };

    const campaign = await prisma.campaign.upsert({
      where: { code: demo.code },
      update: data,
      create: { ...data, code: demo.code },
      select: { id: true },
    });

    // Anything that hasn't finished yet. Tested on endDate rather than
    // `startsInDays > 0`, which was wrong twice over: DEMO01 and DEMO02 run
    // TODAY (startsInDays: -0, which is not > 0), so that test quietly
    // denied ticket types to the two events most likely to be opened first
    // — and an event mid-run is still one you can walk up and buy a ticket
    // for. Only the genuinely finished ones are skipped.
    const tiersAdded = endDate.getTime() > now ? await seedTicketTypes(campaign.id, demo, endDate) : 0;

    console.log(
      `  ${demo.code}  ${demo.name.padEnd(20)} ${tiersAdded > 0 ? `+${tiersAdded} ticket type(s)  ` : ""}${posterUrl}`
    );
  }

  // Read back rather than trusting the writes. If the images still look
  // wrong after a run, this is what tells you whether the problem is the
  // database (URLs never changed) or the browser (URLs changed, old images
  // cached) — two very different fixes, and guessing between them wastes
  // more time than the query costs.
  const written = await prisma.campaign.findMany({
    where: { code: { startsWith: CODE_PREFIX } },
    select: { code: true, eventBannerUrl: true },
    orderBy: { code: "asc" },
  });
  const stale = written.filter((c) => c.eventBannerUrl?.startsWith("/demo-posters/"));
  console.log("");
  console.log(`Verified ${written.length} row(s) in the database.`);
  if (stale.length > 0) {
    console.log(`WARNING: ${stale.length} still point at local SVG posters: ${stale.map((c) => c.code).join(", ")}`);
  }

  console.log("");
  console.log(`Seeded ${DEMOS.length} demo events (${useGeneratedArt ? "generated posters" : "Unsplash photos"}).`);
  console.log(`If the page still shows the old artwork, hard-refresh: Ctrl+Shift+R.`);
  console.log(`Swap artwork:  npm run seed:demo -- --art`);
  console.log(`Remove them:   npm run seed:demo -- --remove`);
}

async function main() {
  if (process.argv.includes("--remove")) {
    await remove();
    return;
  }
  await seed(process.argv.includes("--art"));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
