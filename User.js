const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["student", "teacher", "admin"], default: "student" },
  college: { type: mongoose.Schema.Types.ObjectId, ref: "College", default: null },
  course: { type: String, trim: true, maxlength: 100 },
  branch: { type: String, trim: true, maxlength: 100 },
  semester: { type: String, trim: true, maxlength: 30 },
  verified: { type: Boolean, default: false }
}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
