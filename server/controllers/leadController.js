const Lead = require('../models/Lead');

const normalizePhone = (phone = '') => phone.replace(/\D/g, '').slice(-10);

const getLeads = async (req, res) => {
  try {
    const leads = await Lead.find().sort({ createdAt: -1 });
    return res.json(leads);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const createLead = async (req, res) => {
  try {
    const { name, phone, company, notes } = req.body;

    if (!name || !phone) {
      return res.status(400).json({ message: 'Lead name and phone are required' });
    }

    const cleanPhone = normalizePhone(phone);
    if (cleanPhone.length < 6) {
      return res.status(400).json({ message: 'Enter a valid phone number' });
    }

    const exists = await Lead.findOne({ phone: cleanPhone });
    if (exists) {
      return res.status(409).json({ message: 'A lead with this phone number already exists' });
    }

    const lead = await Lead.create({
      name: name.trim(),
      phone: cleanPhone,
      company: (company || '').trim(),
      notes: (notes || '').trim(),
      assignedTo: req.user._id,
    });

    return res.status(201).json(lead);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const updateLeadStatus = async (req, res) => {
  try {
    const { status, notes } = req.body;
    const lead = await Lead.findById(req.params.id);

    if (!lead) {
      return res.status(404).json({ message: 'Lead not found' });
    }

    if (status) lead.status = status;
    if (typeof notes === 'string') lead.notes = notes.trim();

    const updated = await lead.save();
    return res.json(updated);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

module.exports = { getLeads, createLead, updateLeadStatus };
