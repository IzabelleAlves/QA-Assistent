// Apaga a pasta instalada e a entrada QA-Assistent nos editores.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nodeIsSupported } from "./node-runtime.js";
import { uninstallInstallation } from "./maintenance.js";

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!nodeIsSupported(process.versions.node)) {
    console.error("É preciso Node.js 22 ou superior.");
    process.exit(1);
  }
  uninstallInstallation().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
