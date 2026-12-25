import { defineConfig } from "vitest/config";

// embedded-postgres ends the process with exit code 0 whatever happened, which made a
// crashed or failing run look green in CI. Exit with 1 unless the run really passed.
let passed = false;
process.on("exit", () => {
  if (!passed) process.exitCode = 1;
});

export default defineConfig({
  test: {
    reporters: [
      "default",
      {
        onTestRunEnd(_modules, errors, reason) {
          passed = reason === "passed" && errors.length === 0;
        },
      },
    ],
    globalSetup: "./test/globalSetup.ts",
    setupFiles: ["./test/setupEnv.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
