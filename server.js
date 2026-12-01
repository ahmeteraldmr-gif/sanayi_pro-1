const { createServer } = require("node:http");
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { parse } = require("node:url");
const next = require("next");

// Default to production whenever a built .next bundle exists (e.g. cPanel Passenger / Node.js Selector)
const hasProdBuild = existsSync(join(__dirname, ".next", "BUILD_ID"));
if (!process.env.NODE_ENV && hasProdBuild) {
  process.env.NODE_ENV = "production";
}

const dev = process.env.NODE_ENV !== "production";
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer(async (req, res) => {
      try {
        const parsedUrl = parse(req.url, true);
        await handle(req, res, parsedUrl);
      } catch (err) {
        console.error("Error occurred handling", req.url, err);
        res.statusCode = 500;
        res.end("Internal Server Error");
      }
    })
      .once("error", (err) => {
        console.error(err);
        process.exit(1);
      })
      .listen(port, () => {
        console.log(`> SanayiPro ready on http://${hostname}:${port}`);
      });
  })
  .catch((err) => {
    console.error("Failed to prepare Next.js app", err);
    process.exit(1);
  });
