const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("root launch loads backend configuration and preserves environment overrides", t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ps-config-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const backend = path.join(dir, "backend");
  fs.mkdirSync(backend);
  fs.copyFileSync(path.join(__dirname, "config.js"), path.join(backend, "config.js"));
  fs.writeFileSync(path.join(backend, ".env"), "GOOGLE_APPLICATION_CREDENTIALS=fixture.json");
  const env = { ...process.env, NODE_PATH: path.join(__dirname, "node_modules") };
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  for (const file of ["fixture.json", "override.json"]) {
    const result = spawnSync(process.execPath, ["-e",
      "require('./backend/config'); process.stdout.write(process.env.GOOGLE_APPLICATION_CREDENTIALS)"
    ], { cwd: dir, env, encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, path.join(backend, file));
    env.GOOGLE_APPLICATION_CREDENTIALS = "override.json";
  }
});

test("missing credential file fails without exposing its path", () => {
  const result = spawnSync(process.execPath, ["backend/checkFirebase.js"], {
    cwd: path.dirname(__dirname), encoding: "utf8",
    env: { ...process.env, GOOGLE_APPLICATION_CREDENTIALS: "missing-private-fixture.json" }
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not a readable file/);
  assert.doesNotMatch(result.stdout + result.stderr, /missing-private-fixture/);
});
