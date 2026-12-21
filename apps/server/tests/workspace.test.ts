import { test } from "node:test";
import assert from "node:assert/strict";
import { workspace } from "../src/workspace";
import { temp } from "./helpers";
test("File policy prevents escapes, reserved names, nested paths and overwrites", (t) => {
  const ws = workspace(temp(t));
  for (const name of [
    "../escape.py",
    "C:\\bad.py",
    "a/b.py",
    "nul.py",
    "x.ps1",
    ".env",
    "x:secret.py",
    "app.exe",
  ])
    assert.throws(() => ws.write("sample", name, "bad"));
  assert.throws(() => ws.write("..", "test.py", "bad"));
  ws.write("sample", "safe.py", "a");
  assert.throws(() => ws.write("sample", "safe.py", "b"));
  assert.equal(ws.read("sample", "safe.py").toString(), "a");
});
