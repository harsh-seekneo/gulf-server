import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import { corsOptions } from "./config/cors.js";
import { errorHandler } from "./middlewares/error.middleware.js";

import authRoutes from "./modules/auth/auth.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import adminCatalogRoutes from "./modules/catalog/routes/catalog.admin.routes.js";
import path from "path";

import subscriptionPlanRoutes from "./modules/subscriptionPlan/subscriptionPlan.routes.js";
import seoRoutes from "./modules/seo/seo.routes.js";
import careerRoutes from "./modules/career/career.routes.js";
import dealerRoutes from "./modules/dealer/dealer.routes.js";
import dealerAdminRoutes from "./modules/dealer-verification/dealer.admin.routes.js";

const app = express();

app.use(
  express.static(
    path.resolve(process.cwd(), "public")
  )
);

app.use(cors(corsOptions));

app.use(express.json({ limit: "64kb" }));
app.use(express.urlencoded({ extended: true, limit: "64kb" }));
app.use(cookieParser());



app.get("/health", (req, res) => {
  return res.status(200).json({
    success: true,
    message: "Gulf server is healthy",
  });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/admin/catalog", adminCatalogRoutes);
app.use("/api/v1/admin/subscription-plans", subscriptionPlanRoutes);
app.use("/api/v1/admin/seo", seoRoutes);
app.use("/api/v1/admin/career", careerRoutes);
app.use("/api/v1/dealer", dealerRoutes);
app.use("/api/v1/admin/dealers", dealerAdminRoutes); // ADD THIS// This must always be last.
app.use(errorHandler);

export default app;
