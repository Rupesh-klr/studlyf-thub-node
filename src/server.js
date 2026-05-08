require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const { MongoClient, ObjectId } = require("mongodb");
const { createCorsPolicy, buildCorsOptions } = require("./cors");

const PORT = Number(process.env.PORT || 3001);
const MONGO_URL = process.env.MONGO_URL;
const DB_NAME = process.env.DB_NAME || "studlyf_db";
const NODE_ENV = (process.env.NODE_ENV || "development").toLowerCase();
const JWT_SECRET = process.env.JWT_SECRET || "replace-me-in-render";
const ACCESS_TOKEN_EXPIRE_MINUTES = Number(process.env.ACCESS_TOKEN_EXPIRE_MINUTES || 1440);
const PASSWORD_RESET_MINUTES = Number(process.env.PASSWORD_RESET_MINUTES || 15);
const SUPER_ADMIN_EMAILS = new Set(
  String(process.env.SUPER_ADMIN_EMAILS || "")
    .split(/[\s,]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
);

const ALLOWED_ROLES = new Set([
  "student",
  "institution",
  "judge",
  "mentor",
  "hiring_partner",
  "admin",
  "super_admin",
]);

if (!MONGO_URL) {
  throw new Error("MONGO_URL is required.");
}

const app = express();
const corsPolicy = createCorsPolicy(process.env);

app.use(helmet());
app.use(morgan(NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json({ limit: "1mb" }));
app.use(cors(buildCorsOptions(corsPolicy)));
app.options("*", cors(buildCorsOptions(corsPolicy)));
app.set("trust proxy", 1);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: true,
  legacyHeaders: false,
});

const mongoClient = new MongoClient(MONGO_URL);
let db;
let users;
let passwordResets;

function toUserResponse(user) {
  if (!user) {
    return null;
  }

  return {
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    user_id: String(user._id),
    institution_id: user.institution_id ? String(user.institution_id) : undefined,
    institution_name: user.institution_name || undefined,
  };
}

function signToken(user) {
  return jwt.sign(
    {
      user_id: String(user._id),
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: `${ACCESS_TOKEN_EXPIRE_MINUTES}m` }
  );
}

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function validatePassword(password) {
  const value = String(password || "");
  return value.length >= 8;
}

function validateFullName(fullName) {
  return String(fullName || "").trim().length >= 2;
}

function validateRole(role) {
  return ALLOWED_ROLES.has(String(role || "student").trim());
}

async function getUserById(userId) {
  if (!ObjectId.isValid(userId)) {
    return null;
  }

  return users.findOne({ _id: new ObjectId(userId) });
}

async function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  if (!header.startsWith("Bearer ")) {
    return res.status(401).json({ detail: "Missing or invalid token" });
  }

  try {
    const token = header.slice(7);
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await getUserById(payload.user_id);

    if (!user) {
      return res.status(401).json({ detail: "Invalid or expired token" });
    }

    req.user = user;
    req.tokenPayload = payload;
    return next();
  } catch (error) {
    return res.status(401).json({ detail: "Invalid or expired token" });
  }
}

async function adminRequired(req, res, next) {
  const adminEmailHeader = normalizeEmail(req.headers["x-admin-email"] || "");
  if (adminEmailHeader && SUPER_ADMIN_EMAILS.has(adminEmailHeader)) {
    return next();
  }

  await authRequired(req, res, () => {});
  if (!req.user) {
    return;
  }

  if (!["admin", "super_admin"].includes(req.user.role)) {
    return res.status(403).json({ detail: "Forbidden: admin role required" });
  }

  return next();
}

async function bootstrapAdminAccount() {
  const adminEmail = normalizeEmail(process.env.BOOTSTRAP_ADMIN_EMAIL || "");
  const adminPassword = String(process.env.BOOTSTRAP_ADMIN_PASSWORD || "");
  const adminName = String(process.env.BOOTSTRAP_ADMIN_NAME || "Admin User").trim();

  if (!adminEmail || !adminPassword) {
    return;
  }

  const existing = await users.findOne({ email: adminEmail });
  const password_hash = await bcrypt.hash(adminPassword, 12);

  if (existing) {
    await users.updateOne(
      { email: adminEmail },
      {
        $set: {
          full_name: adminName || existing.full_name,
          role: existing.role === "super_admin" ? existing.role : "admin",
          password_hash,
          updated_at: new Date(),
        },
      }
    );
    return;
  }

  await users.insertOne({
    email: adminEmail,
    full_name: adminName || "Admin User",
    role: "admin",
    password_hash,
    created_at: new Date(),
    updated_at: new Date(),
  });
}

async function initDatabase() {
  db = mongoClient.db(DB_NAME);
  users = db.collection("users");
  passwordResets = db.collection("password_resets");

  await users.createIndex({ email: 1 }, { unique: true });
  await passwordResets.createIndex({ token_hash: 1 }, { unique: true });
  await passwordResets.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });

  await bootstrapAdminAccount();
}

app.get("/", (req, res) => {
  res.json({ message: "Studlyf Node backend is running" });
});

app.get("/health", async (req, res) => {
  try {
    await db.command({ ping: 1 });
    res.json({
      status: "ok",
      database: "connected",
      allowed_origins: corsPolicy.exactOrigins,
    });
  } catch (error) {
    res.status(500).json({ status: "error", database: "down", error: error.message });
  }
});

app.post("/api/auth/signup", authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");
    const fullName = String(req.body.full_name || "").trim();
    const role = String(req.body.role || "student").trim();
    const institutionName = String(req.body.institution_name || "").trim();

    if (!email || !email.includes("@")) {
      return res.status(400).json({ detail: "Valid email is required." });
    }

    if (!validateFullName(fullName)) {
      return res.status(400).json({ detail: "Full name is required." });
    }

    if (!validatePassword(password)) {
      return res.status(400).json({ detail: "Password must be at least 8 characters." });
    }

    if (!validateRole(role)) {
      return res.status(400).json({ detail: "Invalid role." });
    }

    if (role === "institution" && !institutionName) {
      return res.status(400).json({ detail: "Institution name is required for institution accounts." });
    }

    const existing = await users.findOne({ email });
    if (existing) {
      return res.status(409).json({ detail: "An account with this email already exists." });
    }

    const password_hash = await bcrypt.hash(password, 12);
    const document = {
      email,
      full_name: fullName,
      role,
      institution_name: role === "institution" ? institutionName : undefined,
      password_hash,
      created_at: new Date(),
      updated_at: new Date(),
    };

    const result = await users.insertOne(document);
    document._id = result.insertedId;

    const access_token = signToken(document);
    return res.status(201).json({
      access_token,
      user: toUserResponse(document),
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Signup failed." });
  }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ detail: "Email and password are required." });
    }

    const user = await users.findOne({ email });
    if (!user) {
      return res.status(401).json({ detail: "Invalid credentials." });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash || "");
    if (!passwordMatches) {
      return res.status(401).json({ detail: "Invalid credentials." });
    }

    await users.updateOne({ _id: user._id }, { $set: { last_login_at: new Date(), updated_at: new Date() } });

    const access_token = signToken(user);
    return res.json({
      access_token,
      user: toUserResponse(user),
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Login failed." });
  }
});

app.get("/api/auth/me", authRequired, async (req, res) => {
  return res.json(toUserResponse(req.user));
});

app.post("/api/auth/logout", authRequired, async (req, res) => {
  return res.json({ status: "ok" });
});

app.post("/api/auth/forgot-password", authLimiter, async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({ detail: "Email is required." });
    }

    const user = await users.findOne({ email });
    if (user) {
      await passwordResets.deleteMany({ user_id: String(user._id) });

      const token = crypto.randomBytes(32).toString("hex");
      const token_hash = crypto.createHash("sha256").update(token).digest("hex");
      const expires_at = new Date(Date.now() + PASSWORD_RESET_MINUTES * 60 * 1000);

      await passwordResets.insertOne({
        user_id: String(user._id),
        token_hash,
        expires_at,
        created_at: new Date(),
      });

      const resetLink = `${process.env.FRONTEND_URL || "http://localhost:5173"}/reset-password?token=${token}`;
      console.log(`Password reset link for ${email}: ${resetLink}`);
    }

    return res.json({
      message: "If the account exists, a reset link has been sent.",
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to process reset request." });
  }
});

app.post("/api/auth/reset-password", authLimiter, async (req, res) => {
  try {
    const token = String(req.body.token || "").trim();
    const password = String(req.body.password || "");

    if (!token || !password) {
      return res.status(400).json({ detail: "Token and password are required." });
    }

    if (!validatePassword(password)) {
      return res.status(400).json({ detail: "Password must be at least 8 characters." });
    }

    const token_hash = crypto.createHash("sha256").update(token).digest("hex");
    const resetRecord = await passwordResets.findOne({ token_hash });

    if (!resetRecord || new Date(resetRecord.expires_at).getTime() < Date.now()) {
      return res.status(400).json({ detail: "Reset link is invalid or expired." });
    }

    const user = await getUserById(resetRecord.user_id);
    if (!user) {
      return res.status(400).json({ detail: "Reset link is invalid or expired." });
    }

    const password_hash = await bcrypt.hash(password, 12);
    await users.updateOne(
      { _id: user._id },
      { $set: { password_hash, updated_at: new Date() } }
    );
    await passwordResets.deleteMany({ user_id: String(user._id) });

    return res.json({ status: "success" });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Password reset failed." });
  }
});

app.post("/api/v1/auth/promote-to-institution", authRequired, adminRequired, async (req, res) => {
  try {
    const userId = String(req.body.user_id || "").trim();
    if (!userId) {
      return res.status(400).json({ detail: "user_id is required." });
    }

    if (!ObjectId.isValid(userId)) {
      return res.status(400).json({ detail: "Invalid user_id." });
    }

    const result = await users.updateOne(
      { _id: new ObjectId(userId) },
      { $set: { role: "institution", updated_at: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ detail: "User not found." });
    }

    return res.json({ status: "success" });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Role update failed." });
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(500).json({ detail: "Unexpected server error." });
});

async function start() {
  await mongoClient.connect();
  await initDatabase();

  app.listen(PORT, () => {
    console.log(`Studlyf Node backend listening on port ${PORT}`);
    console.log(`Database: ${DB_NAME}`);
    console.log(`Exact CORS origins: ${corsPolicy.exactOrigins.join(", ")}`);
    console.log(`Regex CORS rules: ${corsPolicy.regexes.map((item) => item.toString()).join(" | ")}`);
  });
}

start().catch((error) => {
  console.error("Failed to start backend:", error);
  process.exit(1);
});
