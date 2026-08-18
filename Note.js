const mongoose = require("mongoose");

const noteSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, trim: true, maxlength: 1000 },
  subject: { type: String, required: true, trim: true, maxlength: 100 },
  course: { type: String, trim: true, maxlength: 100 },
  branch: { type: String, trim: true, maxlength: 100 },
  semester: { type: String, trim: true, maxlength: 30 },
  tags: [{ type: String, trim: true, maxlength: 40 }],
  college: { type: mongoose.Schema.Types.ObjectId, ref: "College", required: true },
  uploader: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  fileName: { type: String, required: true },
  originalName: { type: String, required: true },
  downloads: { type: Number, default: 0 },
  approved: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = mongoose.model("Note", noteSchema);
