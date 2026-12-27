require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Lead = require("./models/Lead");

const envPass = (key) => (process.env[key] || process.env.DEMO_PASSWORD || "").trim();

const USERS = [
  {
    name: "Alok Sharma",
    email: "alok@vibhanu.com",
    password: envPass("ALOK_PASSWORD"),
    agentCode: "AGT-101",
    role: "agent",
  },
  {
    name: "Team Manager",
    email: "manager@vibhanu.com",
    password: envPass("MANAGER_PASSWORD"),
    agentCode: "MGR-001",
    role: "admin",
  },
  {
    name: "Suryansh",
    email: "surya@vibhanu.com",
    password: envPass("Surya_Pass"),
    agentCode: "AGT-102",
    role: "agent"
  }
];

const LEADS = [
  {
    name: "Rohan Malhotra",
    phone: "9876543210",
    company: "Apex Realty Gurugram",
    status: "New",
    notes: "Inquired about commercial office lease in Udyog Vihar.",
  },
  {
    name: "Neha Verma",
    phone: "9876543211",
    company: "CloudScale Solutions",
    status: "Follow-Up",
    notes: "Requested pricing breakdown and demo call.",
  },
  {
    name: "Amit Khanna",
    phone: "9876543212",
    company: "DLF Prime Estates",
    status: "Interested",
    notes: "Looking for automated CRM + call tracking for 15 agents.",
  },
  {
    name: "Priya Nair",
    phone: "9876543213",
    company: "Zenith Interiors",
    status: "New",
    notes: "Inbound web form submission.",
  },
];

const upsertUser = async ({ name, email, password, agentCode, role }) => {
  const cleanEmail = email.toLowerCase().trim();
  const existing = await User.findOne({ email: cleanEmail });

  if (existing) {
    existing.name = name;
    existing.agentCode = agentCode;
    existing.role = role;
    existing.password = password;
    await existing.save();
    return existing;
  }

  return User.create({ name, email: cleanEmail, password, agentCode, role });
};

const seedData = async () => {
  for (const data of USERS) {
    if (!data.password || data.password.length < 6) {
      console.error(`Missing or short password for ${data.email}. Check server/.env`);
      process.exit(1);
    }
  }

  try {
    await connectDB();

    let defaultAgentId;
    for (const data of USERS) {
      const user = await upsertUser(data);
      if (!defaultAgentId && user.role === "agent") {
        defaultAgentId = user._id;
      }
    }

    for (const lead of LEADS) {
      await Lead.updateOne(
        { phone: lead.phone },
        { $setOnInsert: { ...lead, assignedTo: defaultAgentId } },
        { upsert: true }
      );
    }

    console.log("Seed complete.");
  } catch (error) {
    console.error("Seed Error:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

seedData();
