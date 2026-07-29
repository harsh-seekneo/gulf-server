import { Router } from "express";

import {
  authenticateAdmin,
  authorizeAdminRoles,
} from "../../middlewares/authAdmin.middleware.js";
import validateRequest from "../../middlewares/validateRequest.middleware.js";
import {
  approveWithdrawalRequest,
  getAdminUserWallet,
  getAdminWallets,
  getAdminWithdrawalRequests,
  markWithdrawalRequestPaid,
  rejectWithdrawalRequest,
} from "./wallet.controller.js";
import {
  markWithdrawalPaidSchema,
  userIdParamSchema,
  walletListQuerySchema,
  withdrawalIdParamSchema,
  withdrawalListQuerySchema,
  withdrawalReviewSchema,
} from "./wallet.validation.js";

const router = Router();

router.use(authenticateAdmin);

const allowWalletWrite = authorizeAdminRoles("SUPER_ADMIN", "ADMIN");

router.get("/", validateRequest(walletListQuerySchema, "query"), getAdminWallets);

router.get(
  "/withdrawals",
  validateRequest(withdrawalListQuerySchema, "query"),
  getAdminWithdrawalRequests,
);

router.patch(
  "/withdrawals/:withdrawalId/approve",
  allowWalletWrite,
  validateRequest(withdrawalIdParamSchema, "params"),
  validateRequest(withdrawalReviewSchema, "body"),
  approveWithdrawalRequest,
);

router.patch(
  "/withdrawals/:withdrawalId/reject",
  allowWalletWrite,
  validateRequest(withdrawalIdParamSchema, "params"),
  validateRequest(withdrawalReviewSchema, "body"),
  rejectWithdrawalRequest,
);

router.patch(
  "/withdrawals/:withdrawalId/mark-paid",
  allowWalletWrite,
  validateRequest(withdrawalIdParamSchema, "params"),
  validateRequest(markWithdrawalPaidSchema, "body"),
  markWithdrawalRequestPaid,
);

router.get(
  "/users/:userId",
  validateRequest(userIdParamSchema, "params"),
  getAdminUserWallet,
);

export default router;
