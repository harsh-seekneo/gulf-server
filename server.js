import dotenv from "dotenv";
dotenv.config();
console.log("ENV CHECK — S3_BUCKET_NAME:", process.env.S3_BUCKET_NAME);

import app from "./src/app.js";
import connectDB from "./src/config/database.js";
import Lead from "./src/modules/leads/lead.model.js";

const PORT = process.env.PORT || 8080;

const startServer = async () => {
  await connectDB();
  await Lead.syncIndexes();

  app.listen(PORT, () => {
    console.log(`Gulf server running on ${PORT}`);
  });
};

startServer().catch((error) => {
  console.error("Server startup failed", error);
  process.exit(1);
});
