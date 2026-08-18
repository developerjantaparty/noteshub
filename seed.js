require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("./models/User");
const College = require("./models/College");
const colleges = [
  { name: "Noida International University", city: "Greater Noida", state: "Uttar Pradesh", code: "NIU" },
  { name: "Amity University", city: "Noida", state: "Uttar Pradesh", code: "AMITY" },
  { name: "Galgotias University", city: "Greater Noida", state: "Uttar Pradesh", code: "GU" },
  { name: "Sharda University", city: "Greater Noida", state: "Uttar Pradesh", code: "SU" },
  { name: "University of Delhi", city: "Delhi", state: "Delhi", code: "DU" }
];
(async()=>{
  await mongoose.connect(process.env.MONGO_URI);
  try { await College.collection.dropIndex("name_1"); } catch(e) {}
  await College.syncIndexes();
  for(const c of colleges) await College.findOneAndUpdate(
    { normalizedName: c.name.toLowerCase(), city: c.city, state: c.state }, c,
    { upsert:true, new:true, setDefaultsOnInsert:true }
  );
  const email=process.env.ADMIN_EMAIL||"admin@noteshub.local", password=process.env.ADMIN_PASSWORD||"Admin@12345";
  const hash=await bcrypt.hash(password,12);
  await User.findOneAndUpdate({email},{name:"NotesHub Admin",email,password:hash,role:"admin",verified:true},{upsert:true,new:true});
  console.log("Seed complete."); console.log(`Admin: ${email}`); console.log(`Password: ${password}`);
  await mongoose.disconnect();
})().catch(e=>{console.error(e);process.exit(1)});
