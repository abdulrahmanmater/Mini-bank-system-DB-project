import dotenv from "dotenv";

import { buildEnv } from "./env-schema";

dotenv.config();

const env = buildEnv(process.env);

export default env;
