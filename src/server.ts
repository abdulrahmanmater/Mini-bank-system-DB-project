import env from "./config/env";
import app from "./app";
import { connectDatabase, disconnectDatabase } from "./config/database";

const start = async (): Promise<void> => {
  try {
    await connectDatabase();
    console.log("Database connected");

    const server = app.listen(env.PORT, () => {
      console.log(`Server running on port ${env.PORT}`);
    });

    server.on("error", async (error) => {
      console.error("HTTP server error:", error.message);

      try {
        await disconnectDatabase();
      } catch (cleanupError) {
        console.error(
          "Database cleanup failed:",
          cleanupError instanceof Error
            ? cleanupError.message
            : String(cleanupError),
        );
      }

      process.exit(1);
    });

    let isShuttingDown = false;

    const shutdown = async (signal: string): Promise<void> => {
      if (isShuttingDown) return;

      isShuttingDown = true;
      console.log(`${signal} received. Shutting down...`);

      const forceExitTimer = setTimeout(() => {
        console.error("Graceful shutdown timed out");
        process.exit(1);
      }, 10000);

      forceExitTimer.unref();

      try {
        try {
          await new Promise<void>((resolve, reject) => {
            server.close((error) => {
              if (error) reject(error);
              else resolve();
            });
          });
        } catch (error) {
          console.error(
            "Error closing HTTP server:",
            error instanceof Error ? error.message : String(error),
          );
          process.exitCode = 1;
        }

        try {
          await disconnectDatabase();
        } catch (error) {
          console.error(
            "Error closing database pool:",
            error instanceof Error ? error.message : String(error),
          );
          process.exitCode = 1;
        }

        if (process.exitCode !== 1) {
          console.log("Server shut down successfully");
          process.exitCode = 0;
        }
      } finally {
        clearTimeout(forceExitTimer);
      }
    };

    process.on("SIGINT", () => void shutdown("SIGINT"));
    process.on("SIGTERM", () => void shutdown("SIGTERM"));
  } catch (error) {
    console.error(
      "Server startup failed:",
      error instanceof Error ? error.message : String(error),
    );

    try {
      await disconnectDatabase();
    } catch (cleanupError) {
      console.error(
        "Database cleanup failed:",
        cleanupError instanceof Error
          ? cleanupError.message
          : String(cleanupError),
      );
    }

    process.exit(1);
  }
};

void start();
