const mongoose = require("mongoose");
const normalize = (v = "") => String(v).trim().toLowerCase().replace(/\s+/g, " ");

const collegeSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 180 },
  normalizedName: { type: String, index: true },
  city: { type: String, trim: true, maxlength: 100 },
  state: { type: String, trim: true, maxlength: 100 },
  code: { type: String, trim: true, uppercase: true, maxlength: 30 },
  logo: { type: String, default: "" }
}, { timestamps: true });

collegeSchema.pre("save", function(next) {
  this.normalizedName = normalize(this.name);
  next();
});

collegeSchema.pre("findOneAndUpdate", function(next) {
  const update = this.getUpdate() || {};
  const name = update.name ?? update.$set?.name;
  if (name) {
    update.$set = { ...(update.$set || {}), normalizedName: normalize(name) };
    this.setUpdate(update);
  }
  next();
});

// A college is unique by name + city + state, so the same name can exist in another state/city.
collegeSchema.index({ normalizedName: 1, city: 1, state: 1 }, { unique: true, name: "college_identity_unique" });
collegeSchema.index({ state: 1, city: 1, name: 1 });

module.exports = mongoose.model("College", collegeSchema);
