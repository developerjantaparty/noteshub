const router = require("express").Router();
const User = require("../models/User");
const { auth } = require("../middleware/auth");

router.get("/profile", auth, async (req, res) => {
  const user = await User.findById(req.user.id).populate("college").select("-password");
  res.json({ user });
});

module.exports = router;
