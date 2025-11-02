import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { v4 as uuidv4 } from "uuid";

dotenv.config();
const app = express();
app.use(cors());
app.use(express.json());

// ---- In-memory store (replace with MongoDB for production) ----
let users = {}; // { referralCode: { userId, referralCode, parentReferralCode, referrals: [], allowedToSubmit, details } }
const REQUIRED_REFERRALS = 5;
const REQUIRED_DEPTH = 1;

// Helper to make referral link
const makeLink = (code) => `${process.env.FRONTEND_URL || "http://localhost:5500"}/?ref=${code}`;

// Nodemailer setup
const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// ============ ROUTES ============

// Register visitor (creates referral code)
app.post("/api/register", (req, res) => {
  const { parentReferralCode } = req.body;

  const userId = uuidv4();
  const referralCode = uuidv4().slice(0, 8);

  users[referralCode] = {
    userId,
    referralCode,
    parentReferralCode,
    referrals: [],
    allowedToSubmit: false,
    details: null,
  };

  // Link referral to parent
  if (parentReferralCode && users[parentReferralCode]) {
    users[parentReferralCode].referrals.push(referralCode);
  }

  res.json({
    ok: true,
    userId,
    referralCode,
    parentReferralCode,
    referralLink: makeLink(referralCode),
    requiredReferrals: REQUIRED_REFERRALS,
    requiredDepth: REQUIRED_DEPTH,
  });
});

// Get referral status
app.get("/api/status/:refCode", (req, res) => {
  const refCode = req.params.refCode;
  const user = users[refCode];

  if (!user) return res.status(404).json({ error: "Invalid referral code" });

  const directReferrals = user.referrals.length;
  const allowedToSubmit = directReferrals >= REQUIRED_REFERRALS;

  // Update user state
  user.allowedToSubmit = allowedToSubmit;

  res.json({
    directReferrals,
    allowedToSubmit,
  });
});

// Submit form (only allowed if referrals completed)
app.post("/api/submit", async (req, res) => {
  const { userId, name, fatherName, city, age, education, whatsapp, course, referralCode } = req.body;

  const user = users[referralCode];
  if (!user) return res.status(400).json({ error: "Invalid referral" });

  if (!user.allowedToSubmit) {
    return res.status(403).json({ error: "Not enough referrals yet." });
  }

  user.details = { name, fatherName, city, age, education, whatsapp, course };

  // Send email to admin (yourself)
  try {
    const mailOptions = {
      from: process.env.EMAIL_USER,
      to: process.env.EMAIL_USER,
      subject: "New Course Registration",
      text: `
New Registration Submission:

Name: ${name}
Father Name: ${fatherName}
City: ${city}
Age: ${age}
Education: ${education}
WhatsApp: ${whatsapp}
Course: ${course}
Referral Code: ${referralCode}
Referrals: ${user.referrals.length}
      `,
    };

    await transporter.sendMail(mailOptions);
    res.json({ ok: true, message: "Submitted successfully." });
  } catch (err) {
    console.error("Email error:", err);
    res.status(500).json({ error: "Email failed" });
  }
});

app.get("/", (req, res) => res.send("Referral system backend running ✅"));

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`✅ Server running on port ${PORT}`));
