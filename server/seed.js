require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Lead = require("./models/Lead");

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "VibhAnu#2026!";

const upsertUser = async ({ name, email, password, agentCode, role }) => {
  const existing = await User.findOne({ email: email.toLowerCase().trim() });
  if (existing) {
    existing.name = name;
    existing.agentCode = agentCode;
    existing.role = role;
    existing.password = password;
    await existing.save();
    return existing;
  }

  return User.create({ name, email, password, agentCode, role });
};

const seedData = async () => {
  try {
    await connectDB();

    const agent = await upsertUser({
      name: "Alok Sharma",
      email: "alok@vibhanu.com",
      password: DEMO_PASSWORD,
      agentCode: "AGT-101",
      role: "agent",
    });

    await upsertUser({
      name: "Team Manager",
      email: "manager@vibhanu.com",
      password: DEMO_PASSWORD,
      agentCode: "MGR-001",
      role: "admin",
    });

    const sampleLeads = [
      {
        name: "Rohan Malhotra",
        phone: "9876543210",
        company: "Apex Realty Gurugram",
        status: "New",
        notes: "Inquired about commercial office lease in Udyog Vihar.",
        assignedTo: agent._id,
      },
      {
        name: "Neha Verma",
        phone: "9876543211",
        company: "CloudScale Solutions",
        status: "Follow-Up",
        notes: "Requested pricing breakdown and demo call.",
        assignedTo: agent._id,
      },
      {
        name: "Amit Khanna",
        phone: "9876543212",
        company: "DLF Prime Estates",
        status: "Interested",
        notes: "Looking for automated CRM + call tracking for 15 agents.",
        assignedTo: agent._id,
      },
      {
        name: "Priya Nair",
        phone: "9876543213",
        company: "Zenith Interiors",
        status: "New",
        notes: "Inbound web form submission.",
        assignedTo: agent._id,
      },
    ];

    for (const lead of sampleLeads) {
      await Lead.updateOne(
        { phone: lead.phone },
        { $setOnInsert: lead },
        { upsert: true }
      );
    }

    console.log("Safe seed complete! Existing leads and call logs were preserved.");
    console.log(`Agent Login   -> alok@vibhanu.com / ${DEMO_PASSWORD}`);
    console.log(`Manager Login -> manager@vibhanu.com / ${DEMO_PASSWORD}`);
    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("Seed Error:", error.message);
    process.exit(1);
  }
};

seedData();
