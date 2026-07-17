import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { corsOptions } from "./config/cors.js";
import { errorHandler } from "./middlewares/error.middleware.js";

const app = express();

app.use(express.json({ limit: "64kb" }));
app.use(cookieParser());
app.use(cors(corsOptions));

app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Gulf server is healthy",
  });
});

app.use(errorHandler);

export default app;
