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
const fs = require("fs").promises;
const path = require("path");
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

// Configure uploads directory
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '..', 'uploads');

const app = express();
const corsPolicy = createCorsPolicy(process.env);

app.use(helmet());
app.use(morgan(NODE_ENV === "production" ? "combined" : "dev"));
app.use(express.json({ limit: "1mb" }));
app.use(cors(buildCorsOptions(corsPolicy)));

// Serve static files from uploads directory
app.use('/uploads', express.static(UPLOADS_DIR, {
  setHeaders: (res, path) => {
    // Allow cross-origin access to uploaded files
    res.set('Access-Control-Allow-Origin', '*');
    // Cache uploaded files for 24 hours
    res.set('Cache-Control', 'public, max-age=86400');
  }
}));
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
let ads;
let courses;
let opportunities;
let opportunityApplications;
let hackathonSubmissions;
let events;
let participants;
let teams;
let judges;
let templates;
let uploads;
let portfolios;

function toUserResponse(user) {
  if (!user) {
    return null;
  }

  return {
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    user_id: user.user_id || String(user._id),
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

function toObjectIdIfValid(value) {
  const asString = String(value || "").trim();
  return ObjectId.isValid(asString) ? new ObjectId(asString) : null;
}

function idVariants(value) {
  const raw = String(value || "").trim();
  if (!raw) {
    return [];
  }

  const variants = [raw];
  const asObjectId = toObjectIdIfValid(raw);
  if (asObjectId) {
    variants.push(asObjectId);
  }
  return variants;
}

function fixHackathonSubmission(doc) {
  if (!doc) {
    return null;
  }
  const payload = { ...doc, _id: String(doc._id) };
  payload.submissionId = payload._id;
  return payload;
}

function parseBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === "") {
    return defaultValue;
  }
  if (typeof value === "boolean") {
    return value;
  }
  const normalized = String(value).trim().toLowerCase();
  return ["1", "true", "yes", "on"].includes(normalized);
}

async function safeCreateIndex(collection, keys, options = {}, config = {}) {
  const {
    label = "index",
    fallbackToNonUnique = false,
  } = config;

  try {
    await collection.createIndex(keys, options);
    return;
  } catch (error) {
    const isDuplicateKey = error && (error.code === 11000 || String(error.message || "").includes("E11000"));

    if (isDuplicateKey) {
      console.warn(`[startup:index] Skipping ${label} due to duplicate existing data: ${error.message}`);

      if (fallbackToNonUnique && options && options.unique) {
        try {
          const fallbackOptions = { ...options };
          delete fallbackOptions.unique;
          await collection.createIndex(keys, fallbackOptions);
          console.warn(`[startup:index] Created non-unique fallback for ${label}.`);
        } catch (fallbackError) {
          console.warn(`[startup:index] Fallback index failed for ${label}: ${fallbackError.message}`);
        }
      }
      return;
    }

    console.warn(`[startup:index] Failed creating ${label}: ${error.message}`);
  }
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
  ads = db.collection("advertisements");
  courses = db.collection("courses");
  opportunities = db.collection("opportunities");
  opportunityApplications = db.collection("opportunity_applications");
  hackathonSubmissions = db.collection("hackathon_submissions");
  events = db.collection("events");
  participants = db.collection("participants");
  teams = db.collection("teams");
  judges = db.collection("judges");
  templates = db.collection("templates");
  uploads = db.collection("uploads");
  portfolios = db.collection("portfolios");

  await safeCreateIndex(users, { email: 1 }, { unique: true }, { label: "users.email unique" });
  await safeCreateIndex(users, { user_id: 1 }, { unique: true }, { label: "users.user_id unique" });
  await safeCreateIndex(passwordResets, { token_hash: 1 }, { unique: true }, { label: "password_resets.token_hash unique" });
  await safeCreateIndex(passwordResets, { expires_at: 1 }, { expireAfterSeconds: 0 }, { label: "password_resets.expires_at ttl" });
  await safeCreateIndex(ads, { order: 1 }, {}, { label: "advertisements.order" });
  await safeCreateIndex(courses, { role_tag: 1 }, {}, { label: "courses.role_tag" });
  await safeCreateIndex(opportunities, { createdAt: -1 }, {}, { label: "opportunities.createdAt" });
  await safeCreateIndex(opportunities, { status: 1 }, {}, { label: "opportunities.status" });
  await safeCreateIndex(opportunityApplications, { user_id: 1 }, {}, { label: "opportunity_applications.user_id" });
  await safeCreateIndex(opportunityApplications, { opportunity_id: 1 }, {}, { label: "opportunity_applications.opportunity_id" });
  await safeCreateIndex(hackathonSubmissions, { hackathonId: 1 }, {}, { label: "hackathon_submissions.hackathonId" });
  await safeCreateIndex(hackathonSubmissions, { institutionId: 1, createdAt: -1 }, {}, { label: "hackathon_submissions.institutionId_createdAt" });
  await safeCreateIndex(hackathonSubmissions, { submittedBy: 1, createdAt: -1 }, {}, { label: "hackathon_submissions.submittedBy_createdAt" });
  await safeCreateIndex(hackathonSubmissions, { assignedJudgeId: 1, status: 1 }, {}, { label: "hackathon_submissions.assignedJudgeId_status" });
  await safeCreateIndex(events, { institution_id: 1, created_at: -1 }, {}, { label: "events.institution_id_created_at" });
  await safeCreateIndex(participants, { user_id: 1, event_id: 1 }, { unique: true }, { label: "participants.user_id_event_id unique", fallbackToNonUnique: true });
  await safeCreateIndex(teams, { event_id: 1, team_name: 1 }, { unique: true }, { label: "teams.event_id_team_name unique", fallbackToNonUnique: true });
  await safeCreateIndex(judges, { user_id: 1 }, {}, { label: "judges.user_id" });
  
  // Search indices
  await safeCreateIndex(templates, { name: "text", description: "text", category: "text" }, {}, { label: "templates.text_search" });
  await safeCreateIndex(uploads, { filename: "text", mimetype: "text", user_id: 1 }, {}, { label: "uploads.text_search" });
  await safeCreateIndex(portfolios, { username: "text", title: "text", content: "text", user_id: 1 }, {}, { label: "portfolios.text_search" });

  await bootstrapAdminAccount();
}

app.get("/", (req, res) => {
  res.json({ message: "Studlyf Node backend is running" });
});

// Serve uploaded files
app.get("/uploads/:category/:filename", async (req, res) => {
  try {
    const { category, filename } = req.params;
    const filePath = path.join(UPLOADS_DIR, category, filename);
    
    // Prevent directory traversal attacks
    const resolvedPath = path.resolve(filePath);
    if (!resolvedPath.startsWith(path.resolve(UPLOADS_DIR))) {
      return res.status(403).json({ detail: "Access denied" });
    }
    
    res.download(filePath);
  } catch (error) {
    return res.status(404).json({ detail: "File not found" });
  }
});

// Alternative: serve any file from uploads
app.get("/uploads/*", async (req, res) => {
  try {
    const filepath = req.params[0];
    const fullPath = path.join(UPLOADS_DIR, filepath);
    
    // Prevent directory traversal attacks
    const resolvedPath = path.resolve(fullPath);
    if (!resolvedPath.startsWith(path.resolve(UPLOADS_DIR))) {
      return res.status(403).json({ detail: "Access denied" });
    }
    
    res.download(fullPath);
  } catch (error) {
    return res.status(404).json({ detail: "File not found" });
  }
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
      user_id: crypto.randomUUID(),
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

// ========== Data Endpoints ==========

app.get("/api/ads", async (req, res) => {
  try {
    const activeAds = await ads
      .find({ active: true })
      .sort({ order: 1 })
      .toArray();
    
    const result = activeAds.map(ad => ({
      ...ad,
      _id: String(ad._id)
    }));
    
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch ads." });
  }
});

app.get("/api/courses", async (req, res) => {
  try {
    const allCourses = await courses
      .find({})
      .toArray();
    
    const result = allCourses.map(course => ({
      ...course,
      _id: String(course._id)
    }));
    
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch courses." });
  }
});

app.get("/api/opportunities", async (req, res) => {
  try {
    const type = req.query.type ? String(req.query.type).trim() : null;
    const institutionId = req.query.institution_id ? String(req.query.institution_id).trim() : null;
    
    const query = { status: "active" };
    
    if (type) {
      query.type = type;
    }
    
    if (institutionId) {
      query.createdBy = institutionId;
    }
    
    const allOpportunities = await opportunities
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();
    
    const result = allOpportunities.map(opp => ({
      ...opp,
      _id: String(opp._id)
    }));
    
    return res.json(result);
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch opportunities." });
  }
});

app.get("/api/opportunities/me/overview", authRequired, async (req, res) => {
  try {
    const userId = String(req.user._id);
    const limit = Math.min(Math.max(1, parseInt(req.query.limit) || 8), 50);
    
    // Get user's applications
    const userApps = await opportunityApplications
      .find({ user_id: userId })
      .toArray();
    
    // Keep newest first for timeline
    const timeline = userApps.slice(0, limit).map(app => ({
      ...app,
      _id: String(app._id),
      opportunity_id: String(app.opportunity_id),
      applied_at: app.applied_at instanceof Date ? app.applied_at.toISOString() : app.applied_at
    }));
    
    const upcoming = [];
    const now = new Date();
    
    for (const app of userApps) {
      let oppId = app.opportunity_id;
      
      // Handle both ObjectId and string formats
      if (typeof oppId === 'string' && ObjectId.isValid(oppId)) {
        oppId = new ObjectId(oppId);
      } else if (typeof oppId === 'string') {
        continue;
      }
      
      const opp = await opportunities.findOne({ _id: oppId });
      if (!opp) continue;
      
      // Calculate next deadline
      let nextDeadline = opp.deadline ? new Date(opp.deadline) : null;
      let nextLabel = "Registration deadline";
      
      const stages = Array.isArray(opp.stages) ? opp.stages : [];
      for (const stage of stages) {
        if (typeof stage !== 'object' || !stage) continue;
        
        const stageDateStr = stage.deadline || stage.endDate || stage.end_date || stage.end || stage.end_time;
        const stageDate = stageDateStr ? new Date(stageDateStr) : null;
        
        if (stageDate && stageDate >= now && (!nextDeadline || stageDate < nextDeadline)) {
          nextDeadline = stageDate;
          nextLabel = stage.name || stage.title || "Stage deadline";
        }
      }
      
      if (!nextDeadline || nextDeadline < now) {
        continue;
      }
      
      const daysLeft = Math.max(0, Math.ceil((nextDeadline - now) / (1000 * 60 * 60 * 24)));
      
      upcoming.push({
        opportunity_id: String(opp._id),
        title: opp.title,
        organization: opp.organization || opp.institution_profile_name,
        type: opp.type,
        status: app.status || "pending",
        next_deadline: nextDeadline.toISOString(),
        next_label: nextLabel,
        days_left: daysLeft
      });
    }
    
    // Sort by next_deadline
    upcoming.sort((a, b) => new Date(a.next_deadline) - new Date(b.next_deadline));
    
    return res.json({
      upcoming: upcoming.slice(0, limit),
      timeline
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch opportunities overview." });
  }
});

// ========== Hackathon Submissions ==========

app.post("/api/hackathons/submissions", authRequired, async (req, res) => {
  try {
    const submission = req.body || {};
    const userPublicId = String(req.user.user_id || req.user._id || "").trim();

    if (!submission.hackathonId) {
      return res.status(400).json({ detail: "hackathonId is required." });
    }

    const hackathonId = String(submission.hackathonId).trim();
    const teamType = String(submission.teamType || "Solo").trim();
    const teamName = String(submission.teamName || "").trim();

    const dupQuery = { hackathonId };
    if (teamType === "Team") {
      if (!teamName) {
        return res.status(400).json({ detail: "teamName is required for Team submissions." });
      }
      dupQuery.teamName = teamName;
    } else {
      dupQuery.submittedBy = userPublicId;
      dupQuery.teamType = "Solo";
    }

    const existing = await hackathonSubmissions.findOne(dupQuery);
    if (existing) {
      return res.status(400).json({ detail: "Team/User has already submitted for this hackathon" });
    }

    let targetEventId = hackathonId;
    const oppByHackathonId = await opportunities.findOne({ _id: toObjectIdIfValid(hackathonId) || hackathonId });
    if (oppByHackathonId && oppByHackathonId.event_link_id) {
      targetEventId = String(oppByHackathonId.event_link_id);
    }

    const submissionDoc = {
      ...submission,
      submittedBy: userPublicId,
      createdAt: new Date(),
      updatedAt: new Date(),
      status: "Pending",
      totalScore: 0.0,
    };
    delete submissionDoc._id;
    delete submissionDoc.id;
    delete submissionDoc.submissionId;

    const participantData = {
      user_id: userPublicId,
      event_id: targetEventId,
      institution_id: submission.institutionId,
      registration_status: "Registered",
      updated_at: new Date(),
    };

    if (req.user) {
      participantData.college_name = req.user.college_name || req.user.institution_name || undefined;
      participantData.department = req.user.department || undefined;
      participantData.year = req.user.year || undefined;
    }

    await participants.updateOne(
      { user_id: userPublicId, event_id: targetEventId },
      {
        $set: participantData,
        $setOnInsert: { registered_at: new Date(), created_at: new Date() },
      },
      { upsert: true }
    );

    if (teamType === "Team" || teamName) {
      const resolvedTeamName = teamName || `Team ${submission.teamLead || userPublicId}`;
      const teamMembers = Array.isArray(submission.teamMembers) ? submission.teamMembers : [];
      const members = [
        { user_id: userPublicId, name: submission.teamLead || req.user.full_name || "Lead", role: "Lead" },
        ...teamMembers.map((name) => ({ name: String(name), role: "Member" })),
      ];

      await teams.updateOne(
        { team_name: resolvedTeamName, event_id: targetEventId },
        {
          $set: {
            event_id: targetEventId,
            team_name: resolvedTeamName,
            team_leader_id: userPublicId,
            status: "Approved",
            updated_at: new Date(),
            members,
          },
          $setOnInsert: { formed_at: new Date(), created_at: new Date() },
        },
        { upsert: true }
      );

      const teamDoc = await teams.findOne({ team_name: resolvedTeamName, event_id: targetEventId });
      if (teamDoc) {
        await participants.updateOne(
          { user_id: userPublicId, event_id: targetEventId },
          { $set: { team_id: String(teamDoc._id) } }
        );
      }
    }

    const result = await hackathonSubmissions.insertOne(submissionDoc);
    submissionDoc._id = result.insertedId;

    return res.status(201).json(fixHackathonSubmission(submissionDoc));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to create hackathon submission." });
  }
});

app.get("/api/hackathons/events/:event_id/submissions", async (req, res) => {
  try {
    const eventId = String(req.params.event_id || "").trim();
    const domain = req.query.domain ? String(req.query.domain).trim() : "";
    const status = req.query.status ? String(req.query.status).trim() : "";
    const judgeId = req.query.judge_id ? String(req.query.judge_id).trim() : "";
    const search = req.query.search ? String(req.query.search).trim() : "";
    const sort = req.query.sort ? String(req.query.sort).trim() : "latest";

    const evVariants = idVariants(eventId);
    const linkedOpp = await opportunities.findOne({ event_link_id: { $in: evVariants } });
    const hackIds = [...evVariants];
    if (linkedOpp) {
      const oppIdStr = String(linkedOpp._id);
      hackIds.push(oppIdStr);
      const oppObjId = toObjectIdIfValid(oppIdStr);
      if (oppObjId) {
        hackIds.push(oppObjId);
      }
    }

    const query = { hackathonId: { $in: hackIds } };
    if (domain) {
      query.domain = domain;
    }
    if (status) {
      query.status = status;
    }
    if (judgeId) {
      query.assignedJudgeId = judgeId;
    }
    if (search) {
      query.$or = [
        { teamName: { $regex: search, $options: "i" } },
        { teamLead: { $regex: search, $options: "i" } },
      ];
    }

    let cursor = hackathonSubmissions.find(query);
    if (sort === "highest_score") {
      cursor = cursor.sort({ totalScore: -1 });
    } else if (sort === "lowest_score") {
      cursor = cursor.sort({ totalScore: 1 });
    } else {
      cursor = cursor.sort({ createdAt: -1 });
    }

    const submissions = await cursor.toArray();
    return res.json(submissions.map(fixHackathonSubmission));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch event submissions." });
  }
});

app.get("/api/hackathons/institution/:institution_id/submissions", async (req, res) => {
  try {
    const institutionId = String(req.params.institution_id || "").trim();
    const submissions = await hackathonSubmissions
      .find({ institutionId })
      .sort({ createdAt: -1 })
      .toArray();
    return res.json(submissions.map(fixHackathonSubmission));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch institution submissions." });
  }
});

app.get("/api/hackathons/submissions/:submission_id", async (req, res) => {
  try {
    const submissionId = String(req.params.submission_id || "").trim();
    if (!ObjectId.isValid(submissionId)) {
      return res.status(400).json({ detail: "Invalid submission id." });
    }

    const submission = await hackathonSubmissions.findOne({ _id: new ObjectId(submissionId) });
    if (!submission) {
      return res.status(404).json({ detail: "Submission not found" });
    }

    return res.json(fixHackathonSubmission(submission));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch submission." });
  }
});

app.patch("/api/hackathons/submissions/assign-judge", async (req, res) => {
  try {
    const submissionIds = Array.isArray(req.body.submission_ids) ? req.body.submission_ids : [];
    const judgeId = String(req.body.judge_id || "").trim();

    if (!submissionIds.length || !judgeId) {
      return res.status(400).json({ detail: "Missing submission_ids or judge_id" });
    }

    const objectIds = submissionIds
      .map((id) => String(id).trim())
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (!objectIds.length) {
      return res.status(400).json({ detail: "No valid submission IDs provided." });
    }

    await hackathonSubmissions.updateMany(
      { _id: { $in: objectIds } },
      { $set: { assignedJudgeId: judgeId, status: "Assigned", updatedAt: new Date() } }
    );

    return res.json({ status: "success", message: `Assigned judge to ${objectIds.length} submissions` });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to assign judge." });
  }
});

app.patch("/api/hackathons/submissions/:submission_id/evaluate", async (req, res) => {
  try {
    const submissionId = String(req.params.submission_id || "").trim();
    if (!ObjectId.isValid(submissionId)) {
      return res.status(400).json({ detail: "Invalid submission id." });
    }

    const rubricScores = req.body.rubricScores && typeof req.body.rubricScores === "object"
      ? req.body.rubricScores
      : {};
    const feedback = String(req.body.feedback || "");

    const totalScore = Object.values(rubricScores).reduce((sum, value) => {
      const numeric = Number(value);
      return sum + (Number.isFinite(numeric) ? numeric : 0);
    }, 0);

    await hackathonSubmissions.updateOne(
      { _id: new ObjectId(submissionId) },
      {
        $set: {
          rubricScores,
          totalScore,
          feedback,
          status: "Evaluated",
          updatedAt: new Date(),
        },
      }
    );

    return res.json({ status: "success", totalScore });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to evaluate submission." });
  }
});

app.get("/api/hackathons/events/:event_id/leaderboard", async (req, res) => {
  try {
    const eventId = String(req.params.event_id || "").trim();
    const includeAll = parseBoolean(req.query.include_all, false);

    const evVariants = idVariants(eventId);
    const linkedOpp = await opportunities.findOne({ event_link_id: { $in: evVariants } });

    const hackIds = [...evVariants];
    if (linkedOpp) {
      const oppIdStr = String(linkedOpp._id);
      hackIds.push(oppIdStr);
      const oppObjId = toObjectIdIfValid(oppIdStr);
      if (oppObjId) {
        hackIds.push(oppObjId);
      }
    }

    const query = { hackathonId: { $in: hackIds } };
    if (!includeAll) {
      query.status = "Evaluated";
    }

    const submissions = await hackathonSubmissions
      .find(query)
      .sort({ totalScore: -1, updatedAt: -1, createdAt: -1 })
      .toArray();

    const leaderboard = submissions.map((submission, index) => ({
      ...fixHackathonSubmission(submission),
      rank: index + 1,
    }));

    return res.json(leaderboard);
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch leaderboard." });
  }
});

app.get("/api/hackathons/events/:event_id/stats", async (req, res) => {
  try {
    const eventId = String(req.params.event_id || "").trim();
    const submissions = await hackathonSubmissions.find({ hackathonId: eventId }).toArray();

    const teamsCount = submissions.length;
    const submissionsCount = submissions.length;

    let totalParticipants = 0;
    for (const submission of submissions) {
      if (String(submission.teamType || "").toLowerCase() === "solo") {
        totalParticipants += 1;
        continue;
      }

      const members = submission.teamMembers;
      if (Array.isArray(members)) {
        totalParticipants += 1 + members.length;
      } else if (typeof members === "string" && members.trim()) {
        totalParticipants += 1 + members.split(",").filter((item) => item.trim()).length;
      } else {
        totalParticipants += 1;
      }
    }

    return res.json({
      participants: totalParticipants,
      teams: teamsCount,
      submissions: submissionsCount,
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch hackathon stats." });
  }
});

app.get("/api/hackathons/my-submission/:event_id", authRequired, async (req, res) => {
  try {
    const eventId = String(req.params.event_id || "").trim();
    const userIdentifiers = [String(req.user.user_id || "").trim(), String(req.user._id || "").trim()].filter(Boolean);

    const evVariants = idVariants(eventId);
    const teamQuery = {
      event_id: { $in: evVariants },
      $or: [
        { members: { $in: userIdentifiers } },
        { "members.user_id": { $in: userIdentifiers } },
      ],
    };
    const userTeam = await teams.findOne(teamQuery);

    const query = {
      hackathonId: { $in: evVariants },
      $or: userIdentifiers.map((id) => ({ submittedBy: id })),
    };

    if (userTeam && userTeam.team_name) {
      query.$or.push({ teamName: userTeam.team_name });
    }

    const submission = await hackathonSubmissions.findOne(query);
    if (!submission) {
      return res.json({ hasSubmitted: false });
    }

    return res.json({ hasSubmitted: true, submission: fixHackathonSubmission(submission) });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Failed to fetch user submission status." });
  }
});

// ========== Search Endpoints ==========

app.get("/api/search", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const type = String(req.query.type || "all").toLowerCase(); // all, templates, uploads, portfolios
    
    if (!q || q.length < 2) {
      return res.status(400).json({ detail: "Search query must be at least 2 characters." });
    }
    
    const results = {
      templates: [],
      uploads: [],
      portfolios: [],
      total: 0
    };
    
    // Search templates
    if (type === "all" || type === "templates") {
      const templateResults = await templates
        .find({ $text: { $search: q } })
        .limit(10)
        .toArray();
      
      results.templates = templateResults.map(t => ({
        _id: String(t._id),
        name: t.name,
        description: t.description,
        category: t.category,
        filename: t.filename,
        type: "template"
      }));
    }
    
    // Search uploads
    if (type === "all" || type === "uploads") {
      const uploadResults = await uploads
        .find({ $text: { $search: q } })
        .limit(10)
        .toArray();
      
      results.uploads = uploadResults.map(u => ({
        _id: String(u._id),
        filename: u.filename,
        mimetype: u.mimetype,
        size: u.size,
        uploaded_by: u.user_id,
        uploaded_at: u.uploaded_at,
        type: "upload"
      }));
    }
    
    // Search portfolios
    if (type === "all" || type === "portfolios") {
      const portfolioResults = await portfolios
        .find({ $text: { $search: q } })
        .limit(10)
        .toArray();
      
      results.portfolios = portfolioResults.map(p => ({
        _id: String(p._id),
        username: p.username,
        title: p.title,
        content: p.content ? p.content.substring(0, 200) : "",
        filename: p.filename,
        created_at: p.created_at,
        user_id: p.user_id,
        type: "portfolio"
      }));
    }
    
    results.total = results.templates.length + results.uploads.length + results.portfolios.length;
    
    return res.json(results);
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Search failed." });
  }
});

app.get("/api/search/templates", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    
    if (!q || q.length < 2) {
      return res.status(400).json({ detail: "Search query must be at least 2 characters." });
    }
    
    const results = await templates
      .find({ $text: { $search: q } })
      .limit(20)
      .toArray();
    
    return res.json(results.map(t => ({
      _id: String(t._id),
      name: t.name,
      description: t.description,
      category: t.category,
      filename: t.filename,
      created_at: t.created_at
    })));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Template search failed." });
  }
});

app.get("/api/search/uploads", authRequired, async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const userId = String(req.user._id);
    
    if (!q || q.length < 2) {
      return res.status(400).json({ detail: "Search query must be at least 2 characters." });
    }
    
    const results = await uploads
      .find({ 
        user_id: userId,
        $text: { $search: q }
      })
      .limit(20)
      .toArray();
    
    return res.json(results.map(u => ({
      _id: String(u._id),
      filename: u.filename,
      mimetype: u.mimetype,
      size: u.size,
      uploaded_at: u.uploaded_at,
      url: u.url
    })));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Upload search failed." });
  }
});

app.get("/api/search/portfolios", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    
    if (!q || q.length < 2) {
      return res.status(400).json({ detail: "Search query must be at least 2 characters." });
    }
    
    const results = await portfolios
      .find({ $text: { $search: q } })
      .limit(20)
      .toArray();
    
    return res.json(results.map(p => ({
      _id: String(p._id),
      username: p.username,
      title: p.title,
      content: p.content ? p.content.substring(0, 300) : "",
      filename: p.filename,
      created_at: p.created_at,
      url: p.url
    })));
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Portfolio search failed." });
  }
});

// Unified search for all content types
app.get("/api/search/all", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const limit = Math.min(parseInt(req.query.limit) || 5, 20);
    
    if (!q || q.length < 2) {
      return res.status(400).json({ detail: "Search query must be at least 2 characters." });
    }
    
    const [templateResults, portfolioResults, uploadResults] = await Promise.all([
      templates.find({ $text: { $search: q } }).limit(limit).toArray(),
      portfolios.find({ $text: { $search: q } }).limit(limit).toArray(),
      uploads.find({ $text: { $search: q } }).limit(limit).toArray()
    ]);
    
    return res.json({
      templates: templateResults.map(t => ({
        _id: String(t._id),
        name: t.name,
        description: t.description,
        category: t.category,
        type: "template"
      })),
      portfolios: portfolioResults.map(p => ({
        _id: String(p._id),
        username: p.username,
        title: p.title,
        type: "portfolio"
      })),
      uploads: uploadResults.map(u => ({
        _id: String(u._id),
        filename: u.filename,
        mimetype: u.mimetype,
        type: "upload"
      }))
    });
  } catch (error) {
    return res.status(500).json({ detail: error.message || "Unified search failed." });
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
