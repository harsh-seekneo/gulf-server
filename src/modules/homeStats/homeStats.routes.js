import { Router } from "express";

import { getHomeStats } from "./homeStats.controller.js";

const router = Router();

router.get("/", getHomeStats);

export default router;
