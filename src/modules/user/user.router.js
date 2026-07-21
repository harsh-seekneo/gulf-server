import express from "express";
import {
  blockUser,
  getUserById,
  getUsers,
  getUserStatistics,
} from "./user.controller.js";
import { authenticateAdmin } from "../../middlewares/authAdmin.middleware.js";


const router = express.Router();

router.use(authenticateAdmin);
router.get("/user-statistics", getUserStatistics);

router.get("/users", getUsers);

router.get("/user", getUserById);

router.patch("/user/block", blockUser);

export default router;
