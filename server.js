import dotenv from "dotenv";
dotenv.config();

import app from "./src/app.js";
import connectDB from "./src/config/database.js";
import Lead from "./src/modules/leads/lead.model.js";
import { startPaymentIntentExpiryScheduler } from "./src/modules/payment/paymentExpiry.job.js";
import { validateTapConfiguration } from "./src/modules/payment/providers/tap.provider.js";

const PORT = process.env.PORT || 8080;

const startServer = async () => {
  validateTapConfiguration();
  await connectDB();
  await Lead.syncIndexes();

  app.listen(PORT, () => {
    console.log(`Gulf server running on ${PORT}`);
    startPaymentIntentExpiryScheduler();
  });
};

startServer().catch((error) => {
  console.error("Server startup failed", error);
  process.exit(1);
});
