import "dotenv/config";
import app from "./app.js";
import connectDB from "./config/db.js";
import { connectAuthDB } from "./lib/auth.js";

const PORT = process.env.PORT || 5000;

const startServer = async (): Promise<void> => {
  try {
    await connectDB();
    await connectAuthDB();

    app.listen(PORT, () => {
      console.log("-----------------------------------");
      console.log("KrishiHaat Backend Started!");
      console.log(`Server: http://localhost:${PORT}`);
      console.log(`Health: http://localhost:${PORT}/api/health`);
      console.log("-----------------------------------");
    });
  } catch (error) {
    console.error("Failed to start KrishiHaat Server:", error);
    process.exit(1);
  }
};

startServer();
