const express = require("express");
const session = require("express-session");
const { MongoStore } = require("connect-mongo");
const passport = require("passport");
const mongoose = require("mongoose");
const morgan = require("morgan");
const cors = require("cors");
require("dotenv").config();
require("./config/passport");

const authRoutes = require("./routes/authRoutes");
const githubRoutes = require("./routes/githubRoutes");
const codeRoutes = require("./routes/codeRoutes");
const flowchartRoutes = require("./routes/flowChartRoutes");
const workflowRoutes = require("./routes/workflowRoutes");
const reportRoutes = require("./routes/reportRoutes");
const assetRoutes = require("./routes/assetRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const { startScheduler } = require("./services/schedulerService");
const { FRONTEND_URL } = require("./lib/constant");

const app = express();

// Database Connection
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB Connected");
    startScheduler();
  })
  .catch((err) => console.error("MongoDB Connection Error:", err));

// Middleware
app.use(cors({ origin: `${FRONTEND_URL}`, credentials: true }));
app.use(express.json());
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: MongoStore.create({
      mongoUrl: process.env.MONGO_URI,
      ttl: 7 * 24 * 60 * 60, // 7 days in seconds
      autoRemove: 'native',
    }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    },
  }),
);
app.use(passport.initialize());
app.use(passport.session());

// Logging
app.use(morgan("dev"));

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/github", githubRoutes);
app.use("/api/code", codeRoutes);
app.use("/api/flowchart", flowchartRoutes);
app.use("/api/workflows", workflowRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/assets", assetRoutes);
app.use("/api/webhooks", webhookRoutes);

// Centralized error handler — must be last middleware
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err.message);
  res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
});

module.exports = app;
