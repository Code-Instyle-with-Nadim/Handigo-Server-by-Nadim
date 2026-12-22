import "dotenv/config";

import { randomBytes, scrypt } from "node:crypto";

import { MongoClient, ObjectId } from "mongodb";

/**
 * Seed the HandiGo database with demo accounts, approved services and bookings.
 *
 * - Safe to run more than once: seeded users are upserted by email, and only
 *   documents tagged with `seedSource: "handigo-seed"` are replaced.
 * - Never touches existing real users, services, bookings or payments.
 * - Creates Better Auth credential accounts with a scrypt password hash that
 *   matches the Better Auth format, so the demo users can sign in normally.
 *
 * Usage: npm run seed
 */

const SEED_SOURCE = "handigo-seed";
const DEMO_PASSWORD = "SeedUser123";

const mongoUri =
  process.env.MONGODB_CONNECT_URI?.trim() ||
  process.env.MONGODB_URI?.trim() ||
  "";

const dbName = process.env.MONGODB_DB?.trim() || "Handigo";

if (!mongoUri) {
  console.error(
    "MONGODB_CONNECT_URI (or MONGODB_URI) is required to run the seed script."
  );
  process.exit(1);
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function dateOnly(daysFromToday) {
  const date = new Date(Date.now() + daysFromToday * 24 * 60 * 60 * 1000);

  return date.toISOString().slice(0, 10);
}

/**
 * Better Auth hashes passwords as `<saltHex>:<scryptHex>` using N=16384,
 * r=16, p=1 and a 64-byte key. Keep this in sync if Better Auth changes its
 * defaults, otherwise the demo users will not be able to sign in.
 */
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");

  return new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      64,
      { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 },
      (error, key) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(`${salt}:${key.toString("hex")}`);
      }
    );
  });
}

const USERS = [
  {
    key: "admin",
    name: "Nadia Karim",
    email: "seed.admin@handigo.test",
    role: "admin",
    phone: "+1 (415) 555-0100",
    area: "Financial District",
    bio: "HandiGo! platform administrator for demo approvals and account reviews.",
  },
  {
    key: "customer1",
    name: "Ayesha Rahman",
    email: "seed.customer@handigo.test",
    role: "customer",
    phone: "+1 (415) 555-0101",
    area: "Mission District",
    bio: "Busy parent who likes keeping the apartment running smoothly.",
  },
  {
    key: "customer2",
    name: "Daniel Okafor",
    email: "seed.customer2@handigo.test",
    role: "customer",
    phone: "+1 (415) 555-0102",
    area: "SoMa",
    bio: "Remote worker with a lot of screens and appliances to keep alive.",
  },
  {
    key: "customer3",
    name: "Mariam Chowdhury",
    email: "seed.customer3@handigo.test",
    role: "customer",
    phone: "+1 (415) 555-0103",
    area: "Noe Valley",
    bio: "Homeowner planning a few room-by-room upgrades.",
  },
  {
    key: "tech1",
    name: "Rafiq Hasan",
    email: "seed.tech1@handigo.test",
    role: "technician",
    phone: "+1 (415) 555-0201",
    area: "Sunset District",
    bio: "EPA-certified refrigeration and AC specialist with 9 years on the tools. Covers cooling, laundry and kitchen appliances.",
  },
  {
    key: "tech2",
    name: "Nusrat Jahan",
    email: "seed.tech2@handigo.test",
    role: "technician",
    phone: "+1 (415) 555-0202",
    area: "Downtown",
    bio: "Board-level smartphone and laptop repair technician. Micro-soldering, screens, batteries and data recovery.",
  },
  {
    key: "tech3",
    name: "Marcus Lee",
    email: "seed.tech3@handigo.test",
    role: "technician",
    phone: "+1 (415) 555-0203",
    area: "Richmond District",
    bio: "Licensed electrician for safe home wiring, fans, lighting and TV mounting jobs.",
  },
];

const SERVICES = [
  {
    title: "AC Deep Clean & Service",
    category: "AC",
    serviceMode: "Home Visit",
    basePrice: 89,
    estimatedDuration: "60–90 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Full coil wash, filter clean and performance check for split or window air conditioners.",
  },
  {
    title: "Split AC Installation",
    category: "AC",
    serviceMode: "Home Visit",
    basePrice: 189,
    estimatedDuration: "2–3 hours",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Mounting, vacuuming, leak test and setup for split air conditioners up to 2 ton capacity.",
  },
  {
    title: "AC Gas Refill & Leak Check",
    category: "AC",
    serviceMode: "Home Visit",
    basePrice: 129,
    estimatedDuration: "75–120 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Pressure test the system, locate leaks and top up refrigerant so your AC cools reliably again.",
  },
  {
    title: "Ceiling Fan Installation",
    category: "Electrical",
    serviceMode: "Home Visit",
    basePrice: 59,
    estimatedDuration: "45–60 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    description:
      "Secure mounting, wiring and balance check for a new ceiling fan, including switch testing.",
  },
  {
    title: "Smart Switch & Socket Repair",
    category: "Electrical",
    serviceMode: "Home Visit",
    basePrice: 49,
    estimatedDuration: "30–45 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    description:
      "Diagnose and replace faulty switches, sockets and dimmers safely with tested replacement parts.",
  },
  {
    title: "Water Heater / Geyser Repair",
    category: "Electrical",
    serviceMode: "Home Visit",
    basePrice: 79,
    estimatedDuration: "45–90 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    description:
      "Troubleshoot heating elements, thermostats and wiring faults on tank and tankless water heaters.",
  },
  {
    title: "Phone Screen Replacement",
    category: "Smartphone",
    serviceMode: "Shop Drop-off",
    basePrice: 99,
    estimatedDuration: "45–60 min",
    serviceArea: "Downtown workshop",
    technician: "tech2",
    description:
      "Original-grade display replacement for cracked or unresponsive phone screens, with touch testing.",
  },
  {
    title: "Phone Battery Replacement",
    category: "Smartphone",
    serviceMode: "Shop Drop-off",
    basePrice: 59,
    estimatedDuration: "30–45 min",
    serviceArea: "Downtown workshop",
    technician: "tech2",
    description:
      "Restore all-day battery life with a tested replacement battery and a full charge health check.",
  },
  {
    title: "Laptop Screen Repair",
    category: "Laptop & PC",
    serviceMode: "Shop Drop-off",
    basePrice: 149,
    estimatedDuration: "90–120 min",
    serviceArea: "Downtown workshop",
    technician: "tech2",
    description:
      "Replace damaged laptop panels and fix hinge or bezel issues while preserving your data.",
  },
  {
    title: "PC Tune-Up & Virus Removal",
    category: "Laptop & PC",
    serviceMode: "Home Visit",
    basePrice: 69,
    estimatedDuration: "60–90 min",
    serviceArea: "San Francisco",
    technician: "tech2",
    description:
      "Speed up your computer, remove malware, clean startup programs and check drive health.",
  },
  {
    title: "Data Recovery & OS Reinstall",
    category: "Laptop & PC",
    serviceMode: "Shop Drop-off",
    basePrice: 119,
    estimatedDuration: "2–4 hours",
    serviceArea: "Downtown workshop",
    technician: "tech2",
    description:
      "Recover files from failing drives and reinstall a clean operating system with updated drivers.",
  },
  {
    title: "Fridge Cooling Diagnostic",
    category: "Refrigerator",
    serviceMode: "Home Visit",
    basePrice: 79,
    estimatedDuration: "45–75 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Check compressor, thermostat and gas pressure when your fridge stops cooling properly.",
  },
  {
    title: "Refrigerator Door Seal Replacement",
    category: "Refrigerator",
    serviceMode: "Home Visit",
    basePrice: 69,
    estimatedDuration: "45–60 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Replace worn gaskets to keep cold air inside, stop condensation and cut energy bills.",
  },
  {
    title: "TV Wall Mount Installation",
    category: "TV",
    serviceMode: "Home Visit",
    basePrice: 89,
    estimatedDuration: "60–90 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    description:
      "Level wall mounting with cable management for TVs up to 65 inches, drywall or brick.",
  },
  {
    title: "Smart TV Setup & Tuning",
    category: "TV",
    serviceMode: "Home Visit",
    basePrice: 55,
    estimatedDuration: "30–60 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    description:
      "Connect streaming apps, calibrate picture settings and tune channels for the best picture.",
  },
  {
    title: "Washing Machine Repair",
    category: "Washing Machine",
    serviceMode: "Home Visit",
    basePrice: 89,
    estimatedDuration: "60–90 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Fix drainage, spin, noise and control board faults for both front-load and top-load machines.",
  },
  {
    title: "Washing Machine Deep Clean",
    category: "Washing Machine",
    serviceMode: "Home Visit",
    basePrice: 65,
    estimatedDuration: "45–60 min",
    serviceArea: "San Francisco",
    technician: "tech1",
    description:
      "Drum descaling, filter clean and inlet hose check to remove odors and detergent residue.",
  },
  {
    title: "Ceiling Fan Regulator Replacement",
    category: "Electrical",
    serviceMode: "Home Visit",
    basePrice: 39,
    estimatedDuration: "30–45 min",
    serviceArea: "San Francisco",
    technician: "tech3",
    approvalStatus: "pending",
    description:
      "Replace a buzzing or dead fan regulator with a modern stepped regulator and test each speed.",
  },
  {
    title: "Phone Charging Port Repair",
    category: "Smartphone",
    serviceMode: "Shop Drop-off",
    basePrice: 49,
    estimatedDuration: "45–60 min",
    serviceArea: "Downtown workshop",
    technician: "tech2",
    approvalStatus: "pending",
    description:
      "Clean, reflow or replace a loose charging port so your phone charges at full speed again.",
  },
  {
    title: "TV Panel Replacement",
    category: "TV",
    serviceMode: "Shop Drop-off",
    basePrice: 199,
    estimatedDuration: "1–2 days",
    serviceArea: "Downtown workshop",
    technician: "tech3",
    approvalStatus: "rejected",
    description:
      "Replace cracked or lined LCD panels on select TV models. Awaiting updated parts supplier details.",
  },
];

const BOOKINGS = [
  {
    customer: "customer1",
    serviceTitle: "AC Deep Clean & Service",
    status: "requested",
    createdAtDaysAgo: 1,
    preferredInDays: 2,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "The bedroom AC is blowing warm air and making a rattling sound at high fan speed. Needs a deep service before summer.",
  },
  {
    customer: "customer2",
    serviceTitle: "Washing Machine Repair",
    status: "requested",
    createdAtDaysAgo: 2,
    preferredInDays: 3,
    address: "455 Folsom St, Unit 12, San Francisco, CA",
    problem:
      "The front-load washer stops after the rinse cycle and leaves water in the drum. Error code F21 appears on the display.",
  },
  {
    customer: "customer1",
    serviceTitle: "Phone Screen Replacement",
    status: "accepted",
    createdAtDaysAgo: 5,
    preferredInDays: 1,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "Dropped the phone on tile and the screen is cracked across the top half. Touch still works but the display flickers.",
  },
  {
    customer: "customer3",
    serviceTitle: "TV Wall Mount Installation",
    status: "accepted",
    createdAtDaysAgo: 7,
    preferredInDays: 4,
    address: "780 Church St, San Francisco, CA",
    problem:
      "Need a 55 inch TV mounted above the fireplace with a full-motion bracket and cables hidden in the wall.",
  },
  {
    customer: "customer2",
    serviceTitle: "Split AC Installation",
    status: "in-progress",
    createdAtDaysAgo: 10,
    preferredInDays: 0,
    address: "455 Folsom St, Unit 12, San Francisco, CA",
    problem:
      "New 1.5 ton split AC unit is ready to install in the living room. Ceiling bracket can go on the left wall near the window.",
  },
  {
    customer: "customer1",
    serviceTitle: "Laptop Screen Repair",
    status: "in-progress",
    createdAtDaysAgo: 12,
    preferredInDays: 0,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "Work laptop screen has dark vertical lines and the hinge is loose after a bag drop at the airport.",
  },
  {
    customer: "customer1",
    serviceTitle: "AC Deep Clean & Service",
    status: "completed",
    paymentStatus: "paid",
    createdAtDaysAgo: 35,
    preferredInDays: -32,
    completedDaysAgo: 32,
    paidDaysAgo: 31,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "Living room mini-split had weak airflow and a musty smell. Requested a full coil and filter deep clean.",
  },
  {
    customer: "customer2",
    serviceTitle: "Fridge Cooling Diagnostic",
    status: "completed",
    paymentStatus: "paid",
    createdAtDaysAgo: 60,
    preferredInDays: -57,
    completedDaysAgo: 57,
    paidDaysAgo: 56,
    address: "455 Folsom St, Unit 12, San Francisco, CA",
    problem:
      "Freezer is frozen solid but the refrigerator section stays warm. Suspect a blocked defrost vent or thermostat fault.",
  },
  {
    customer: "customer3",
    serviceTitle: "Smart TV Setup & Tuning",
    status: "completed",
    paymentStatus: "paid",
    createdAtDaysAgo: 95,
    preferredInDays: -92,
    completedDaysAgo: 92,
    paidDaysAgo: 91,
    address: "780 Church St, San Francisco, CA",
    problem:
      "New 65 inch smart TV needs streaming apps signed in, picture modes calibrated and soundbar connected over HDMI ARC.",
  },
  {
    customer: "customer1",
    serviceTitle: "Washing Machine Deep Clean",
    status: "completed",
    paymentStatus: "paid",
    createdAtDaysAgo: 125,
    preferredInDays: -122,
    completedDaysAgo: 122,
    paidDaysAgo: 121,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "Washer leaves a mildew smell on clothes and there is dark residue in the rubber door seal. Needs a full deep clean.",
  },
  {
    customer: "customer3",
    serviceTitle: "AC Gas Refill & Leak Check",
    status: "completed",
    paymentStatus: "paid",
    createdAtDaysAgo: 75,
    preferredInDays: -72,
    completedDaysAgo: 72,
    paidDaysAgo: 70,
    address: "780 Church St, San Francisco, CA",
    problem:
      "Outdoor AC unit runs constantly but cannot cool the study below 26 degrees. Likely low refrigerant after years of use.",
  },
  {
    customer: "customer2",
    serviceTitle: "Laptop Screen Repair",
    status: "completed",
    paymentStatus: "unpaid",
    createdAtDaysAgo: 15,
    preferredInDays: -12,
    completedDaysAgo: 12,
    address: "455 Folsom St, Unit 12, San Francisco, CA",
    problem:
      "13 inch laptop display has a large pressure spot and washed-out colors in the lower right corner. Cracked bezel as well.",
  },
  {
    customer: "customer3",
    serviceTitle: "Ceiling Fan Installation",
    status: "completed",
    paymentStatus: "unpaid",
    createdAtDaysAgo: 4,
    preferredInDays: -1,
    completedDaysAgo: 1,
    address: "780 Church St, San Francisco, CA",
    problem:
      "Replacing an old wobbling ceiling fan in the guest bedroom with a new 52 inch fan with remote and light kit.",
  },
  {
    customer: "customer1",
    serviceTitle: "PC Tune-Up & Virus Removal",
    status: "rejected",
    createdAtDaysAgo: 20,
    preferredInDays: 5,
    address: "2140 Mission St, Apt 4B, San Francisco, CA",
    problem:
      "Desktop PC takes several minutes to boot and shows pop-up advertisements on the login screen.",
  },
  {
    customer: "customer2",
    serviceTitle: "TV Wall Mount Installation",
    status: "cancelled",
    createdAtDaysAgo: 18,
    preferredInDays: 8,
    address: "455 Folsom St, Unit 12, San Francisco, CA",
    problem:
      "Planned to wall mount a 50 inch TV in the bedroom but decided to keep it on the existing media console instead.",
  },
];

async function ensureUser(usersCollection, accountsCollection, user) {
  const now = new Date();
  const existing = await usersCollection.findOne({ email: user.email });
  const profile = {
    name: user.name,
    email: user.email,
    image: "",
    role: user.role,
    phone: user.phone,
    area: user.area,
    bio: user.bio,
    updatedAt: now,
  };

  let userId;

  if (existing) {
    userId = existing._id;
    await usersCollection.updateOne({ _id: userId }, { $set: profile });
  } else {
    const result = await usersCollection.insertOne({
      ...profile,
      emailVerified: true,
      createdAt: now,
    });
    userId = result.insertedId;
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await accountsCollection.updateOne(
    { userId, providerId: "credential" },
    {
      $set: {
        accountId: String(userId),
        password: passwordHash,
        updatedAt: now,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );

  return { ...user, id: userId };
}

async function run() {
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();

    const db = client.db(dbName);
    const usersCollection = db.collection("user");
    const accountsCollection = db.collection("account");
    const servicesCollection = db.collection("services");
    const bookingsCollection = db.collection("bookings");
    const paymentsCollection = db.collection("payments");

    console.log(`Seeding database "${dbName}"...`);

    const seededUsers = {};

    for (const user of USERS) {
      seededUsers[user.key] = await ensureUser(
        usersCollection,
        accountsCollection,
        user
      );
    }

    // Replace only previously seeded records; real records stay untouched.
    await paymentsCollection.deleteMany({ seedSource: SEED_SOURCE });
    await bookingsCollection.deleteMany({ seedSource: SEED_SOURCE });
    await servicesCollection.deleteMany({ seedSource: SEED_SOURCE });

    const serviceDocs = SERVICES.map((service, index) => {
      const technician = seededUsers[service.technician];
      const createdAt = daysAgo(2 + index * 2);
      const approvalStatus = service.approvalStatus || "approved";

      return {
        seedSource: SEED_SOURCE,
        title: service.title,
        category: service.category,
        description: service.description,
        image: "",
        basePrice: service.basePrice,
        estimatedDuration: service.estimatedDuration,
        serviceMode: service.serviceMode,
        serviceArea: service.serviceArea,
        technicianId: String(technician.id),
        technicianName: technician.name,
        technicianEmail: technician.email,
        approvalStatus,
        isAvailable: true,
        rating: approvalStatus === "approved" ? 4.6 + (index % 4) * 0.1 : 0,
        reviewCount: approvalStatus === "approved" ? 12 + index * 3 : 0,
        createdAt,
        updatedAt: createdAt,
      };
    });

    const serviceResult = await servicesCollection.insertMany(serviceDocs);
    const servicesByTitle = new Map(
      serviceDocs.map((service, index) => [
        service.title,
        {
          ...service,
          id: serviceResult.insertedIds[index],
          technicianKey: SERVICES[index].technician,
        },
      ])
    );

    const bookingDocs = [];
    const paymentPlans = [];

    BOOKINGS.forEach((booking, index) => {
      const service = servicesByTitle.get(booking.serviceTitle);

      if (!service) {
        throw new Error(`Seed service not found: ${booking.serviceTitle}`);
      }

      const customer = seededUsers[booking.customer];
      const technician = seededUsers[service.technicianKey];

      if (!customer || !technician) {
        throw new Error(
          `Seed user not found for booking: ${booking.serviceTitle}`
        );
      }

      const paymentStatus = booking.paymentStatus || "unpaid";
      const isCompleted = booking.status === "completed";
      const createdAt = daysAgo(booking.createdAtDaysAgo);
      const updatedAt =
        isCompleted && booking.completedDaysAgo
          ? daysAgo(booking.completedDaysAgo)
          : createdAt;
      const finalAmount = isCompleted ? service.basePrice : null;

      bookingDocs.push({
        seedSource: SEED_SOURCE,
        serviceId: String(service.id),
        serviceTitle: service.title,
        serviceImage: service.image,
        category: service.category,
        basePrice: service.basePrice,
        finalAmount,
        customerId: String(customer.id),
        customerName: customer.name,
        customerEmail: customer.email,
        customerPhone: customer.phone,
        customerAddress: booking.address,
        technicianId: String(technician.id),
        technicianName: technician.name,
        technicianEmail: technician.email,
        preferredDate: dateOnly(booking.preferredInDays),
        problemDescription: booking.problem,
        status: booking.status,
        paymentStatus,
        createdAt,
        updatedAt,
      });

      if (isCompleted && paymentStatus === "paid" && booking.paidDaysAgo) {
        paymentPlans.push({
          index,
          bookingIndex: bookingDocs.length - 1,
          service,
          customer,
          technician,
          amount: service.basePrice,
          paidDaysAgo: booking.paidDaysAgo,
        });
      }
    });

    const bookingResult = await bookingsCollection.insertMany(bookingDocs);
    const bookingIds = bookingResult.insertedIds;

    const paymentDocs = paymentPlans.map((plan) => {
      const bookingId = String(bookingIds[plan.bookingIndex]);
      const paidAt = daysAgo(plan.paidDaysAgo);

      return {
        seedSource: SEED_SOURCE,
        bookingId,
        customerId: String(plan.customer.id),
        customerName: plan.customer.name,
        customerEmail: plan.customer.email,
        technicianId: String(plan.technician.id),
        technicianName: plan.technician.name,
        technicianEmail: plan.technician.email,
        serviceId: String(plan.service.id),
        serviceTitle: plan.service.title,
        amount: plan.amount,
        transactionId: `seed_txn_${String(plan.index + 1).padStart(3, "0")}`,
        stripeSessionId: `cs_seed_${new ObjectId().toHexString()}`,
        paidAt,
        createdAt: paidAt,
      };
    });

    if (paymentDocs.length > 0) {
      await paymentsCollection.insertMany(paymentDocs);
    }

    const approvedCount = serviceDocs.filter(
      (service) => service.approvalStatus === "approved"
    ).length;
    const statusCounts = bookingDocs.reduce((counts, booking) => {
      counts[booking.status] = (counts[booking.status] || 0) + 1;
      return counts;
    }, {});

    console.log(`Users ready: ${USERS.length}`);
    console.log(
      `Services inserted: ${serviceDocs.length} (${approvedCount} approved)`
    );
    console.log(
      `Bookings inserted: ${bookingDocs.length} ${JSON.stringify(statusCounts)}`
    );
    console.log(`Payments inserted: ${paymentDocs.length}`);
    console.log("");
    console.log("Demo accounts (password for all):", DEMO_PASSWORD);
    console.log("  Admin:     ", "seed.admin@handigo.test");
    console.log("  Customer:  ", "seed.customer@handigo.test");
    console.log("  Customer 2:", "seed.customer2@handigo.test");
    console.log("  Customer 3:", "seed.customer3@handigo.test");
    console.log("  Technician:", "seed.tech1@handigo.test");
    console.log("  Technician:", "seed.tech2@handigo.test");
    console.log("  Technician:", "seed.tech3@handigo.test");
    console.log("");
    console.log(
      "Note: use these demo accounts only in development or demo databases."
    );
  } finally {
    await client.close();
  }
}

run().catch((error) => {
  console.error("Seed failed:", error);
  process.exitCode = 1;
});
