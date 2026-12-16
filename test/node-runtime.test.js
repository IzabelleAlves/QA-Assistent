import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  nodeIsSupported,
  nodeZipFromShasums,
  npmCliPath,
} from "../scripts/node-runtime.js";

test("aceita Node 22 ou mais novo", () => {
  assert.equal(nodeIsSupported("22.14.0"), true);
  assert.equal(nodeIsSupported("v25.1.0"), true);
  assert.equal(nodeIsSupported("20.11.0"), false);
  assert.equal(nodeIsSupported("atual"), false);
});

test("escolhe o zip do Windows e confere o hash na lista oficial", () => {
  const text = [
    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  node-v22.14.0-win-arm64.zip",
    "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb  node-v22.14.0-win-x64.zip",
    "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc  node-v22.14.0-linux-x64.tar.xz",
  ].join("\n");
  assert.deepEqual(nodeZipFromShasums(text, "x64"), {
    hash: "b".repeat(64),
    name: "node-v22.14.0-win-x64.zip",
  });
  assert.equal(nodeZipFromShasums(text, "arm64").name.endsWith("win-arm64.zip"), true);
  assert.throws(() => nodeZipFromShasums("sem zip\n", "x64"), /Node\.js 22/);
});

test("o npm fica ao lado do node.exe usado na instalação", () => {
  assert.equal(
    npmCliPath(path.join("C:", "App", "node", "node.exe")),
    path.join("C:", "App", "node", "node_modules", "npm", "bin", "npm-cli.js"),
  );
});
