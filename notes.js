const router = require("express").Router();
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const Note = require("../models/Note");
const College = require("../models/College");
const User = require("../models/User");
const { auth } = require("../middleware/auth");

const uploadDir = path.join(__dirname, "..", "uploads");
const maxMb = Number(process.env.MAX_FILE_SIZE_MB || 15);

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    cb(null, `${Date.now()}-${Math.round(Math.random()*1e9)}-${safe}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: maxMb * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const isPdf = file.mimetype === "application/pdf" || path.extname(file.originalname).toLowerCase() === ".pdf";
    cb(isPdf ? null : new Error("Only PDF files are allowed."), isPdf);
  }
});

router.get("/", async (req, res) => {
  try {
    const {
      q, college, state, city, subject, course, branch, semester, role,
      sort = "newest", page = 1, limit = 12
    } = req.query;

    const filter = { approved: true };
    if (college) filter.college = college;
    if (state || city) {
      const cf = {};
      if (state) cf.state = state;
      if (city) cf.city = city;
      const matching = await College.find(cf).select("_id");
      filter.college = { $in: matching.map(c => c._id) };
    }
    if (subject) filter.subject = { $regex: subject, $options: "i" };
    if (course) filter.course = { $regex: course, $options: "i" };
    if (branch) filter.branch = { $regex: branch, $options: "i" };
    if (semester) filter.semester = semester;

    if (q) {
      const users = await User.find({
        $or: [
          { name: { $regex: q, $options: "i" } },
          { email: { $regex: q, $options: "i" } }
        ]
      }).select("_id").limit(100);

      const colleges = await College.find({
        name: { $regex: q, $options: "i" }
      }).select("_id").limit(100);

      filter.$or = [
        { title: { $regex: q, $options: "i" } },
        { subject: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
        { tags: { $regex: q, $options: "i" } },
        { uploader: { $in: users.map(u => u._id) } },
        { college: { $in: colleges.map(c => c._id) } }
      ];
    }

    if (role) {
      const users = await User.find({ role }).select("_id").limit(10000);
      filter.uploader = { $in: users.map(u => u._id) };
    }

    const sortObj = sort === "popular" ? { downloads: -1 } : { createdAt: -1 };
    const pageNum = Math.max(Number(page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(limit) || 12, 1), 50);

    const [notes, total] = await Promise.all([
      Note.find(filter)
        .populate("college", "name city state code")
        .populate("uploader", "name role verified college")
        .sort(sortObj)
        .skip((pageNum - 1) * pageSize)
        .limit(pageSize),
      Note.countDocuments(filter)
    ]);

    res.json({ notes, total, page: pageNum, pages: Math.ceil(total / pageSize) });
  } catch (err) {
    res.status(500).json({ message: "Unable to fetch notes.", error: err.message });
  }
});

router.get("/mine/uploads", auth, async (req, res) => {
  const notes = await Note.find({ uploader: req.user.id })
    .populate("college", "name city state code logo")
    .sort({ createdAt: -1 });
  res.json({ notes });
});

router.get("/:id", async (req, res) => {
  try {
    const note = await Note.findOne({ _id: req.params.id, approved: true })
      .populate("college")
      .populate("uploader", "name role verified college course branch semester");
    if (!note) return res.status(404).json({ message: "Note not found." });
    res.json({ note });
  } catch {
    res.status(400).json({ message: "Invalid note ID." });
  }
});

router.post("/", auth, upload.single("pdf"), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Please upload a PDF." });
    if (!["student", "teacher"].includes(req.user.role)) {
      fs.unlinkSync(req.file.path);
      return res.status(403).json({ message: "Only students and teachers can upload notes." });
    }

    const user = await User.findById(req.user.id);
    if (!user?.college) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: "Your account has no college selected." });
    }

    const college = await College.findById(user.college);
    if (!college) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ message: "College not found." });
    }

    const tags = String(req.body.tags || "")
      .split(",")
      .map(x => x.trim())
      .filter(Boolean)
      .slice(0, 15);

    const note = await Note.create({
      title: req.body.title,
      description: req.body.description,
      subject: req.body.subject,
      course: req.body.course,
      branch: req.body.branch,
      semester: req.body.semester,
      tags,
      college: user.college,
      uploader: user._id,
      fileName: req.file.filename,
      originalName: req.file.originalname,
      approved: true
    });

    const result = await Note.findById(note._id)
      .populate("college", "name city state code")
      .populate("uploader", "name role verified");

    res.status(201).json({ note: result });
  } catch (err) {
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ message: err.message || "Upload failed." });
  }
});

router.get("/:id/download", auth, async (req, res) => {
  try {
    const note = await Note.findOne({ _id: req.params.id, approved: true });
    if (!note) return res.status(404).json({ message: "Note not found." });

    const filePath = path.join(uploadDir, note.fileName);
    if (!fs.existsSync(filePath)) return res.status(404).json({ message: "PDF file is missing." });

    await Note.updateOne({ _id: note._id }, { $inc: { downloads: 1 } });
    res.download(filePath, note.originalName);
  } catch {
    res.status(500).json({ message: "Download failed." });
  }
});


module.exports = router;
