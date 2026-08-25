import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "path";

import { corsOptions } from "./config/cors.js";
import { errorHandler } from "./middlewares/error.middleware.js";
import {
  apiLimiter,
  secureHeaders,
} from "./middlewares/security.middleware.js";

import authRoutes from "./modules/auth/auth.routes.js";
import adminRoutes from "./modules/admin/admin.routes.js";
import adminCatalogRoutes from "./modules/catalog/catalog.admin.routes.js";
import adminUserRoutes from "./modules/user/user.router.js";
import userProfileRoutes from "./modules/user/user.profile.router.js";

import careerRoutes from "./modules/career/career.routes.js";
import careerPublicRoutes from "./modules/career/career.public.routes.js";

import subscriptionPlanRoutes from "./modules/subscriptionPlan/subscriptionPlan.routes.js";
import subscriptionPlanPublicRoutes from "./modules/subscriptionPlan/subscriptionPlan.public.routes.js";
import advertisementSubscriptionRoutes from "./modules/advertisementSubscription/advertisementSubscription.routes.js";
import advertisementSubscriptionPublicRoutes from "./modules/advertisementSubscription/advertisementSubscription.public.routes.js";
import advertisementRoutes from "./modules/advertisement/advertisement.routes.js";
import advertisementDealerRoutes from "./modules/advertisement/advertisement.dealer.routes.js";
import advertisementPublicRoutes from "./modules/advertisement/advertisement.public.routes.js";
import seoRoutes from "./modules/seo/seo.routes.js";
import userSubscriptionRoutes from "./modules/userSubscription/userSubscription.routes.js";
import vehicleListingRoutes from "./modules/vehicleListing/vehicleListing.routes.js";
import catalogPublicRoutes from "./modules/catalog/catalog.public.routes.js";
import vehicleListingAdminRoutes from "./modules/vehicleListing/vehicleListing.admin.routes.js";
import walletRoutes from "./modules/wallet/wallet.routes.js";
import walletAdminRoutes from "./modules/wallet/wallet.admin.routes.js";
import savedVehicleRoutes from "./modules/savedVehicle/savedVehicle.routes.js";
import paymentRoutes from "./modules/payment/payment.routes.js";
import notificationRoutes from "./modules/notifications/notification.routes.js";

import dealerRoutes from "./modules/dealer/dealer.routes.js";
import dealerAdminRoutes from "./modules/dealer-verification/dealer.admin.routes.js";
import dealerDashboardRoutes from "./modules/dealerDashboard/dealerDashboard.routes.js";
import leadRoutes from "./modules/leads/lead.routes.js";
import dealerLeadRoutes from "./modules/leads/lead.dealer.routes.js";
import adminLeadRoutes from "./modules/leads/lead.admin.routes.js";
import contactUsRoutes from "./modules/contactUs/contactUs.routes.js";
import contactUsPublicRoutes from "./modules/contactUs/contactUs.public.routes.js";
import analyticsRoutes from "./modules/analytics/analytics.routes.js";

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(secureHeaders);

app.use(express.static(path.resolve(process.cwd(), "public")));

app.use(cors(corsOptions));
app.use("/api/v1", apiLimiter);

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
app.use("/api/v1/user", userProfileRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/admin", adminUserRoutes);
app.use("/api/v1/admin/catalog", adminCatalogRoutes);
app.use("/api/v1/admin/subscription-plans", subscriptionPlanRoutes);
app.use("/api/v1/subscription-plans", subscriptionPlanPublicRoutes);
app.use("/api/v1/admin/advertisement-subscriptions", advertisementSubscriptionRoutes);
app.use("/api/v1/admin/advertisements", advertisementRoutes);
app.use("/api/v1/advertisement-subscriptions", advertisementSubscriptionPublicRoutes);
app.use("/api/v1/advertisements", advertisementPublicRoutes);
app.use("/api/v1/admin/seo", seoRoutes);
app.use("/api/v1/admin/career", careerRoutes);
app.use("/api/v1/career", careerPublicRoutes);
app.use("/api/v1/user-subscriptions", userSubscriptionRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/wallet", walletRoutes);
app.use("/api/v1/vehicle-listings", vehicleListingRoutes);
app.use("/api/v1/saved-vehicles", savedVehicleRoutes);
app.use("/api/v1/leads", leadRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/admin/leads", adminLeadRoutes);
app.use("/api/v1/catalog", catalogPublicRoutes);
app.use("/api/v1/admin/vehicle-listings", vehicleListingAdminRoutes);
app.use("/api/v1/admin/wallets", walletAdminRoutes);
app.use("/api/v1/admin/contact-us", contactUsRoutes);
app.use("/api/v1/contact-us", contactUsPublicRoutes);
app.use("/api/v1/admin/analytics", analyticsRoutes);
// This must always be last.
app.use("/api/v1/dealer/leads", dealerLeadRoutes);
app.use("/api/v1/dealer/advertisements", advertisementDealerRoutes);
app.use("/api/v1/dealer", dealerRoutes);
app.use("/api/v1/admin/dealers", dealerAdminRoutes);
app.use("/api/v1/dealer/dashboard", dealerDashboardRoutes);

app.use(errorHandler);

export default app;
