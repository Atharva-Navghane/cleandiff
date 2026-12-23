const test = require("node:test");
const assert = require("node:assert/strict");

// Load diff.js (browser module that attaches to window.CleanDiff)
global.window = {};
require("./diff.js");

const {
  splitLines,
  computeDiff,
  collapseUnchanged,
  toSideBySideRows,
  countChanges,
  formatJson,
  computeInlineDiff,
  redactSecrets,
  formatUnifiedDiffText,
} = window.CleanDiff;

test("splitLines handles empty text and CRLF endings", () => {
  assert.deepEqual(splitLines(""), []);
  assert.deepEqual(splitLines("a\r\nb\rc\nd"), ["a", "b", "c", "d"]);
});

test("computeDiff and countChanges accurately classify lines", () => {
  const ops = computeDiff("a\nb\nc", "a\nx\nc\nd");
  assert.deepEqual(countChanges(ops), { added: 2, removed: 1, unchanged: 2 });
  assert.equal(toSideBySideRows(ops).length, 4);
});

test("computeDiff supports ignoreWhitespace and ignoreCase", () => {
  const ws = computeDiff("  hello   world  ", "hello world", {
    ignoreWhitespace: true,
  });
  assert.deepEqual(countChanges(ws), { added: 0, removed: 0, unchanged: 1 });

  const ic = computeDiff("Hello World", "hello world", {
    ignoreCase: true,
  });
  assert.deepEqual(countChanges(ic), { added: 0, removed: 0, unchanged: 1 });
});

test("collapseUnchanged keeps context around changes and omits markers from export", () => {
  const left = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n");
  const right = Array.from({ length: 12 }, (_, i) =>
    i === 6 ? "LINE 7 CHANGED" : `line ${i + 1}`
  ).join("\n");

  const ops = computeDiff(left, right);
  const collapsed = collapseUnchanged(ops, 2);

  assert.deepEqual(
    collapsed.map((o) => (o.type === "collapse" ? `collapse(${o.count})` : o.type)),
    ["collapse(4)", "same", "same", "del", "add", "same", "same", "collapse(3)"]
  );
  assert.equal(formatUnifiedDiffText(collapsed).split("\n").length, 6);
});

test("formatJson pretty-prints, sorts object keys, and preserves array order", () => {
  const res = formatJson('{"b":1,"a":{"z":2,"c":3},"arr":[3,1,2]}', {
    sortKeys: true,
  });
  assert.equal(res.ok, true);
  assert.equal(
    res.text,
    '{\n  "a": {\n    "c": 3,\n    "z": 2\n  },\n  "arr": [\n    3,\n    1,\n    2\n  ],\n  "b": 1\n}'
  );

  const bad = formatJson("{not valid json}");
  assert.equal(bad.ok, false);
  assert.ok(bad.error.length > 0);
});

test("computeInlineDiff pinpoints changed tokens and merges adjacent runs", () => {
  const version = computeInlineDiff('"version": "1.0.0",', '"version": "1.1.0",');
  assert.deepEqual(
    version.left.filter((t) => t.changed).map((t) => t.text),
    ["0"]
  );
  assert.deepEqual(
    version.right.filter((t) => t.changed).map((t) => t.text),
    ["1"]
  );

  const full = computeInlineDiff("wow this is so cool", "msbfmbefhbwedf");
  assert.deepEqual(full.left, [{ text: "wow this is so cool", changed: true }]);
  assert.deepEqual(full.right, [{ text: "msbfmbefhbwedf", changed: true }]);

  const charDiff = computeInlineDiff("colour", "color", "char");
  assert.deepEqual(
    charDiff.left.filter((t) => t.changed).map((t) => t.text),
    ["u"]
  );
  assert.deepEqual(
    charDiff.right.filter((t) => t.changed),
    []
  );
});

test("redactSecrets masks sensitive values and is idempotent", () => {
  const input = [
    '{"app":"cleandiff","api_key":"demo_value_123","email":"test@example.com"}',
    "DB_PASSWORD=super_secret_pw",
    "Authorization: Bearer abcdef1234567890",
    "OPENAI_KEY=sk-testexample000000000000",
  ].join("\n");

  const first = redactSecrets(input);
  assert.equal(first.count, 5);
  assert.ok(first.text.includes('"app":"cleandiff"'));
  assert.ok(first.text.includes('"api_key":"[REDACTED]"'));
  assert.ok(first.text.includes('"email":"[REDACTED_EMAIL]"'));
  assert.ok(first.text.includes("DB_PASSWORD=[REDACTED]"));
  assert.ok(first.text.includes("Authorization: Bearer [REDACTED]"));
  assert.ok(first.text.includes("OPENAI_KEY=[REDACTED]"));

  const second = redactSecrets(first.text);
  assert.equal(second.count, 0);
});

test("formatUnifiedDiffText outputs plain +/- lines", () => {
  const ops = computeDiff("hello world", "hello cleandiff");
  assert.equal(formatUnifiedDiffText(ops), "- hello world\n+ hello cleandiff");
});
