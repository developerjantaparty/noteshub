const router = require("express").Router();
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const College = require("../models/College");
const { auth } = require("../middleware/auth");

function sign(user) {
  return jwt.sign(
    { id: user._id.toString(), role: user.role, name: user.name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );
}

function safeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    verified: user.verified,
    college: user.college,
    course: user.course,
    branch: user.branch,
    semester: user.semester
  };
}

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role, college, course, branch, semester } = req.body;

    if (!name || !email || !password || !role || !college) {
      return res.status(400).json({ message: "Name, email, password, role and college are required." });
    }

    if (!["student", "teacher"].includes(role)) {
      return res.status(400).json({ message: "Invalid role." });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) return res.status(409).json({ message: "Email already registered." });

    const collegeDoc = await College.findById(college);
    if (!collegeDoc) return res.status(400).json({ message: "Selected college not found." });

    const hash = await bcrypt.hash(password, 12);

    const user = await User.create({
      name, email: email.toLowerCase(), password: hash, role, college,
      course, branch, semester,
      verified: role === "student"
    });

    const populated = await User.findById(user._id).populate("college");
    res.status(201).json({ token: sign(user), user: safeUser(populated) });
  } catch (err) {
    res.status(500).json({ message: "Registration failed.", error: err.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: String(email || "").toLowerCase() }).populate("college");

    if (!user || !(await bcrypt.compare(password || "", user.password))) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    res.json({ token: sign(user), user: safeUser(user) });
  } catch (err) {
    res.status(500).json({ message: "Login failed." });
  }
});

router.get("/me", auth, async (req, res) => {
  const user = await User.findById(req.user.id).populate("college").select("-password");
  if (!user) return res.status(404).json({ message: "User not found." });
  res.json({ user: safeUser(user) });
});

module.exports = router;
