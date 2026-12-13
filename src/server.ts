// server.ts
import app from "./app";
import env from "./config/env";
import { connectDatabase, disconnectDatabase } from "./config/database";

const start = async (): Promise<void> => {
  try {
    await connectDatabase();
    console.log("Database connected");

    const server = app.listen(env.PORT, () => {
      console.log(`Server running on port ${env.PORT}`);
    });

    const shutdown = async (): Promise<void> => {
      console.log("Shutting down server");
      server.close(async () => {
        await disconnectDatabase();
        process.exit(0);
      });
    };

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
};

void start();
