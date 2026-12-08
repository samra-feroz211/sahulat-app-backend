import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import connectDB from "../config/db.js";
import User from "../models/User.js";
import Provider from "../models/Provider.js";
import Wallet from "../models/Wallet.js";

// Synthetic dev data only. Never use these credentials in production.
const PASSWORD = "Password123!";

const seedUsers = [
  { name: "Admin Sahulat", email: "admin@sahulat.test", role: "admin" },
  { name: "Ayesha Customer", email: "customer@sahulat.test", role: "customer", area: "DHA" },
  {
    name: "Bilal Provider",
    email: "provider@sahulat.test",
    role: "provider",
    area: "DHA",
    category: "Home Services",
  },
];

async function seed() {
  await connectDB();
  const hash = await bcrypt.hash(PASSWORD, 12);

  for (const s of seedUsers) {
    let user = await User.findOne({ email: s.email });
    if (!user) {
      user = await User.create({
        name: s.name,
        email: s.email,
        password: hash,
        role: s.role,
        area: s.area,
      });
    }
    if (s.role === "provider") {
      await Provider.updateOne(
        { user: user._id },
        {
          $setOnInsert: {
            category: s.category,
            areas: [s.area],
            verificationStatus: "verified",
          },
        },
        { upsert: true }
      );
    }
    if (s.role === "customer") {
      await Wallet.updateOne(
        { user: user._id },
        { $setOnInsert: { balance: 5000 } },
        { upsert: true }
      );
    }
  }

  console.log(`Seed complete. All seed users use password: ${PASSWORD}`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
