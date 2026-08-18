const router = require("express").Router();
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const XLSX = require("xlsx");
const User = require("../models/User");
const Note = require("../models/Note");
const College = require("../models/College");
const { auth, adminOnly } = require("../middleware/auth");

router.use(auth, adminOnly);
const logoDir = path.join(__dirname, "..", "uploads", "college-logos");
if (!fs.existsSync(logoDir)) fs.mkdirSync(logoDir, { recursive: true });
const logoUpload = multer({
  storage: multer.diskStorage({
    destination: logoDir,
    filename: (req, file, cb) => cb(null, `${req.params.id}-${Date.now()}${path.extname(file.originalname).toLowerCase()}`)
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(png|jpe?g|webp|gif)$/i.test(file.mimetype))
});
const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const clean = v => String(v ?? "").trim();
const key = (name, city, state) => [name, city, state].map(x => clean(x).toLowerCase().replace(/\s+/g, " ")).join("|");

router.get("/stats", async (req, res) => {
  const [users, students, teachers, notes, colleges, downloads] = await Promise.all([
    User.countDocuments(), User.countDocuments({ role: "student" }), User.countDocuments({ role: "teacher" }),
    Note.countDocuments(), College.countDocuments(), Note.aggregate([{ $group: { _id: null, total: { $sum: "$downloads" } } }])
  ]);
  res.json({ users, students, teachers, notes, colleges, downloads: downloads[0]?.total || 0 });
});

router.get("/users", async (req, res) => {
  const users = await User.find().populate("college", "name").select("-password").sort({ createdAt: -1 }).limit(500);
  res.json({ users });
});
router.patch("/users/:id/verify", async (req, res) => {
  const user = await User.findByIdAndUpdate(req.params.id, { verified: !!req.body.verified }, { new: true }).select("-password");
  if (!user) return res.status(404).json({ message: "User not found." }); res.json({ user });
});
router.delete("/users/:id", async (req, res) => {
  if (String(req.user.id) === String(req.params.id)) return res.status(400).json({ message: "You cannot delete your own admin account." });
  const user = await User.findById(req.params.id); if (!user) return res.status(404).json({ message: "User not found." });
  const notes = await Note.find({ uploader: user._id }); for (const note of notes) { const file = path.join(__dirname, "..", "uploads", note.fileName); if (fs.existsSync(file)) fs.unlinkSync(file); }
  await Note.deleteMany({ uploader: user._id }); await User.deleteOne({ _id: user._id }); res.json({ message: "User deleted." });
});
router.get("/notes", async (req, res) => { const notes = await Note.find().populate("college", "name").populate("uploader", "name role verified").sort({ createdAt: -1 }).limit(500); res.json({ notes }); });
router.patch("/notes/:id/approval", async (req, res) => { const note = await Note.findByIdAndUpdate(req.params.id, { approved: !!req.body.approved }, { new: true }); if (!note) return res.status(404).json({ message: "Note not found." }); res.json({ note }); });
router.delete("/notes/:id", async (req, res) => { const note = await Note.findById(req.params.id); if (!note) return res.status(404).json({ message: "Note not found." }); const file = path.join(__dirname, "..", "uploads", note.fileName); if (fs.existsSync(file)) fs.unlinkSync(file); await Note.deleteOne({ _id: note._id }); res.json({ message: "Note deleted." }); });

router.get("/colleges", async (req, res) => { const colleges = await College.find().sort({ name: 1 }).limit(1000); res.json({ colleges }); });

router.post("/colleges", async (req, res) => {
  const { name, city, state, code, logo } = req.body; if (!name) return res.status(400).json({ message: "College name is required." });
  try { const college = await College.create({ name, city, state, code, logo }); res.status(201).json({ college, duplicate: false }); }
  catch (err) { if (err.code === 11000) return res.status(409).json({ message: "Duplicate college: same name, city and state already exists.", duplicate: true }); res.status(400).json({ message: err.message }); }
});

router.post("/colleges/:id/logo", logoUpload.single("logo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Please upload a PNG, JPG, WEBP or GIF logo (max 2 MB)." });
  const college = await College.findById(req.params.id); if (!college) return res.status(404).json({ message: "College not found." });
  if (college.logo && college.logo.startsWith("/uploads/college-logos/")) { const old = path.join(__dirname, "..", college.logo); if (fs.existsSync(old)) fs.unlinkSync(old); }
  college.logo = `/uploads/college-logos/${req.file.filename}`; await college.save(); res.json({ college });
});

router.post("/colleges/import", importUpload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Upload a CSV or Excel (.xlsx/.xls) file." });
  try {
    const wb = XLSX.read(req.file.buffer, { type: "buffer" });
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    if (!rows.length) return res.status(400).json({ message: "The file has no rows." });
    const existing = await College.find({}, "name city state code").lean();
    const seen = new Set(existing.map(c => key(c.name, c.city, c.state)));
    const created = [], duplicates = [], invalid = [];
    for (let i=0;i<rows.length;i++) {
      const row = rows[i];
      const name = clean(row.name || row.Name || row.college || row.College || row["College Name"]);
      const city = clean(row.city || row.City);
      const state = clean(row.state || row.State);
      const code = clean(row.code || row.Code || row["College Code"]);
      const logo = clean(row.logo || row.Logo || row["Logo URL"]);
      if (!name) { invalid.push({ row: i+2, reason: "College name missing" }); continue; }
      const k = key(name, city, state);
      if (seen.has(k)) { duplicates.push({ row: i+2, name, city, state, reason: "Already exists or duplicated in file" }); continue; }
      seen.add(k); created.push({ name, normalizedName: name.toLowerCase().replace(/\s+/g, " "), city, state, code, logo });
    }
    let inserted = 0;
    if (created.length) { const result = await College.insertMany(created, { ordered: false }); inserted = result.length; }
    res.json({ message: `Import complete: ${inserted} added, ${duplicates.length} duplicates, ${invalid.length} invalid.`, inserted, duplicates, invalid });
  } catch (err) { res.status(400).json({ message: `Import failed: ${err.message}` }); }
});

router.delete("/colleges/:id", async (req, res) => {
  const used = await User.exists({ college: req.params.id }); if (used) return res.status(400).json({ message: "Cannot delete a college used by users." });
  const college = await College.findByIdAndDelete(req.params.id); if (!college) return res.status(404).json({ message: "College not found." });
  if (college.logo && college.logo.startsWith("/uploads/college-logos/")) { const f=path.join(__dirname,"..",college.logo.replace(/^\//, "")); if(fs.existsSync(f)) fs.unlinkSync(f); }
  res.json({ message: "College deleted." });
});
module.exports = router;
