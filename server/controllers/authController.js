const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getProviderConfig } = require("../services/telephonyAdapter");

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "7d" });
};

const loginUser = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user || !(await user.matchPassword(password))) {
      return res.status(401).json({ message: "Invalid email or password" });
    }

    return res.json({
      token: generateToken(user._id),
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        agentCode: user.agentCode,
        role: user.role,
      },
      telephony: getProviderConfig(),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const getMe = async (req, res) => {
  return res.json({
    user: {
      id: req.user._id,
      name: req.user.name,
      email: req.user.email,
      agentCode: req.user.agentCode,
      role: req.user.role,
    },
    telephony: getProviderConfig(),
  });
};

module.exports = { loginUser, getMe };
