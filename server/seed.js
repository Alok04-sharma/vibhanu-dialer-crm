require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Lead = require("./models/Lead");

const seedData = async () => {
  try {
    await connectDB();

    await User.deleteMany({});
    await Lead.deleteMany({});

    const [agent] = await User.create([
      {
        name: "Alok Sharma",
        email: "alok@vibhanu.com",
        password: "password123",
        agentCode: "AGT-101",
        role: "agent",
      },
      {
        name: "Team Manager",
        email: "manager@vibhanu.com",
        password: "password123",
        agentCode: "MGR-001",
        role: "admin",
      },
    ]);

    await Lead.create([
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
    ]);

    console.log("Seed complete!");
    console.log("Agent Login   -> alok@vibhanu.com / password123");
    console.log("Manager Login -> manager@vibhanu.com / password123");
    await mongoose.connection.close();
    process.exit(0);
  } catch (error) {
    console.error("Seed Error:", error.message);
    process.exit(1);
  }
};

seedData();
