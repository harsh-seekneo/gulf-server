const developmentOrigins = [
  "http://localhost:3000",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:5173",
];

const getAllowedOrigins = () =>
  new Set(
    [
      process.env.FRONTEND_URL,
      ...(process.env.CORS_ORIGINS || "").split(","),
      ...(process.env.NODE_ENV === "production" ? [] : developmentOrigins),
    ]
      .map((value) => String(value || "").trim().replace(/\/$/, ""))
      .filter(Boolean)
  );

export const corsOrigin = (origin, callback) => {
  if (process.env.NODE_ENV !== "production") {
    callback(null, true);
    return;
  }

  if (!origin || getAllowedOrigins().has(String(origin).replace(/\/$/, ""))) {
    callback(null, true);
    return;
  }

  callback(new Error("Origin is not allowed"));
};

export const corsOptions = {
  origin: corsOrigin,
  credentials: true,
};
