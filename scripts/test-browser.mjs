import { createServer, preview } from "vite";
import { spawn } from "node:child_process";
const address = { host: "127.0.0.1", port: 0, strictPort: true };
const testBuild = process.env.COMMON_E2E_PREVIEW === "1";
const server = testBuild
  ? await preview({ preview: address })
  : await createServer({ server: address });
if (!testBuild) await server.listen();
try {
  const listener = server.httpServer?.address();
  if (!listener || typeof listener === "string") throw new Error("Browser test server did not open a TCP listener");
  const child = spawn(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
    {
      stdio: "inherit",
      env: { ...process.env, COMMON_E2E_SERVER: `http://127.0.0.1:${listener.port}` },
    },
  );
  process.exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });
} finally {
  if (testBuild) {
    await new Promise((resolve, reject) => {
      server.httpServer.close(error => error ? reject(error) : resolve());
    });
  } else {
    await server.close();
  }
}
