const router = require("express").Router();
const College = require("../models/College");
const { auth } = require("../middleware/auth");

const clean = v => String(v ?? "").trim();
const norm = v => clean(v).toLowerCase().replace(/\s+/g, " ");

router.get("/", async (req, res) => {
  try {
    const q = clean(req.query.q), state = clean(req.query.state), city = clean(req.query.city);
    const filter = {};
    if (state) filter.state = state;
    if (city) filter.city = city;
    if (q) filter.$or = [
      { name: { $regex: q, $options: "i" } }, { code: { $regex: q, $options: "i" } },
      { city: { $regex: q, $options: "i" } }, { state: { $regex: q, $options: "i" } }
    ];
    const colleges = await College.find(filter).sort({ state: 1, city: 1, name: 1 }).limit(1000);
    const stateFilter = state ? { state } : {};
    const cityFilter = city ? { ...stateFilter, city } : stateFilter;
    const [states, cities] = await Promise.all([
      College.distinct("state"),
      College.distinct("city", cityFilter)
    ]);
    res.json({ colleges, states: states.filter(Boolean).sort(), cities: cities.filter(Boolean).sort() });
  } catch (err) { res.status(500).json({ message: "Unable to load colleges." }); }
});

// Students/teachers can add a missing college during registration.
router.post("/self-register", async (req, res) => {
  try {
    const name = clean(req.body.name), state = clean(req.body.state), city = clean(req.body.city), code = clean(req.body.code);
    if (!name || !state || !city) return res.status(400).json({ message: "College name, state and city are required." });
    const existing = await College.findOne({ normalizedName: norm(name), city, state });
    if (existing) return res.status(409).json({ message: "This college already exists. Please select it from the college list.", college: existing, duplicate: true });
    const college = await College.create({ name, state, city, code });
    res.status(201).json({ college, created: true });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "This college already exists. Please select it from the list.", duplicate: true });
    res.status(400).json({ message: err.message });
  }
});

module.exports = router;
