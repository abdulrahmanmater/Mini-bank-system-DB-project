import express from "express";
import cors from "cors";
import helmet from "helmet";

import { buildCorsOptions } from "./config/cors";
import env from "./config/env";
import { globalErrorHandler } from "./middlewares/global-error-handler";
import { notFound } from "./middlewares/not-found.middleware";
import routes from "./routes";

const app = express();

app.use(helmet());
app.use(cors(buildCorsOptions(env)));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "OK",
  });
});

app.use("/api", routes);

app.use(notFound);

app.use(globalErrorHandler);

export default app;
