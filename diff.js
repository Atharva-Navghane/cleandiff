/*
 * diff.js — Pure comparison logic (the "brain" of CleanDiff).
 *
 * This file never touches the HTML page. It takes plain strings in
 * and returns structured diff results out.
 */

(function (root) {
  "use strict";

  /**
   * Splits text into lines, handling both Windows (\r\n) and Unix (\n) endings.
   * An empty string produces an empty array (0 lines).
   */
  function splitLines(text) {
    if (!text) return [];
    return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  }

  /**
   * Normalizes a line for comparison based on optional flags without
   * altering the text that gets displayed on screen.
   */
  function normalizeLine(line, options) {
    let out = line;
    if (options && options.ignoreWhitespace) {
      out = out.trim().replace(/\s+/g, " ");
    }
    if (options && options.ignoreCase) {
      out = out.toLowerCase();
    }
    return out;
  }

  /**
   * Compares two strings line by line using the Longest Common Subsequence (LCS)
   * algorithm. Returns an ordered list of operations:
   *   { type: "same" | "add" | "del", text, oldLine, newLine }
   *
   * Optional flags: { ignoreWhitespace, ignoreCase }.
   */
  function computeDiff(leftText, rightText, options) {
    const a = splitLines(leftText);
    const b = splitLines(rightText);
    const normA = a.map((line) => normalizeLine(line, options));
    const normB = b.map((line) => normalizeLine(line, options));
    const m = a.length;
    const n = b.length;

    // Build table where dp[i][j] = length of LCS for normA[i..] and normB[j..]
    const dp = new Array(m + 1);
    for (let i = 0; i <= m; i++) {
      dp[i] = new Int32Array(n + 1);
    }

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (normA[i] === normB[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    // Walk forward through the table to produce readable diff operations
    const ops = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (normA[i] === normB[j]) {
        ops.push({ type: "same", text: b[j], oldLine: i + 1, newLine: j + 1 });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "del", text: a[i], oldLine: i + 1, newLine: null });
        i++;
      } else {
        ops.push({ type: "add", text: b[j], oldLine: null, newLine: j + 1 });
        j++;
      }
    }

    while (i < m) {
      ops.push({ type: "del", text: a[i], oldLine: i + 1, newLine: null });
      i++;
    }

    while (j < n) {
      ops.push({ type: "add", text: b[j], oldLine: null, newLine: j + 1 });
      j++;
    }

    return ops;
  }

  /**
   * Collapses long runs of unchanged lines, keeping `context` lines
   * around each change. Inserts marker items: { type: "collapse", count }.
   */
  function collapseUnchanged(ops, context) {
    const keep = typeof context === "number" ? context : 2;
    const isChange = ops.map((op) => op.type !== "same");
    if (!isChange.some(Boolean)) {
      return ops;
    }

    const visible = new Array(ops.length).fill(false);
    for (let i = 0; i < ops.length; i++) {
      if (isChange[i]) {
        const start = Math.max(0, i - keep);
        const end = Math.min(ops.length - 1, i + keep);
        for (let k = start; k <= end; k++) {
          visible[k] = true;
        }
      }
    }

    const result = [];
    let hidden = 0;
    for (let i = 0; i < ops.length; i++) {
      if (visible[i]) {
        if (hidden > 0) {
          result.push({ type: "collapse", count: hidden });
          hidden = 0;
        }
        result.push(ops[i]);
      } else {
        hidden++;
      }
    }
    if (hidden > 0) {
      result.push({ type: "collapse", count: hidden });
    }
    return result;
  }

  /**
   * Pairs consecutive deletions and additions next to each other
   * so the Side-by-Side view aligns changed lines cleanly.
   */
  function toSideBySideRows(ops) {
    const rows = [];
    let i = 0;

    while (i < ops.length) {
      const op = ops[i];

      if (op.type === "same" || op.type === "collapse") {
        rows.push({ left: op, right: op });
        i++;
        continue;
      }

      const dels = [];
      const adds = [];

      while (i < ops.length && ops[i].type === "del") {
        dels.push(ops[i]);
        i++;
      }
      while (i < ops.length && ops[i].type === "add") {
        adds.push(ops[i]);
        i++;
      }

      const maxLen = Math.max(dels.length, adds.length);
      for (let k = 0; k < maxLen; k++) {
        rows.push({
          left: k < dels.length ? dels[k] : null,
          right: k < adds.length ? adds[k] : null,
        });
      }
    }

    return rows;
  }

  /**
   * Counts added, removed, and unchanged lines in a diff result.
   */
  function countChanges(ops) {
    let added = 0;
    let removed = 0;
    let unchanged = 0;

    for (const op of ops) {
      if (op.type === "add") added++;
      else if (op.type === "del") removed++;
      else unchanged++;
    }

    return { added, removed, unchanged };
  }

  /**
   * Recursively sorts all object keys alphabetically so two JSON objects with
   * the same data don't show fake diffs just because keys are in a different order.
   * Arrays keep their original order because order matters in lists.
   */
  function sortObjectKeys(value) {
    if (Array.isArray(value)) {
      return value.map(sortObjectKeys);
    }
    if (value !== null && typeof value === "object") {
      const sorted = {};
      for (const key of Object.keys(value).sort()) {
        sorted[key] = sortObjectKeys(value[key]);
      }
      return sorted;
    }
    return value;
  }

  /**
   * Pretty-prints a JSON string with 2-space indentation.
   * Returns { ok: true, text } on success, or { ok: false, error } if invalid.
   */
  function formatJson(text, options) {
    const trimmed = text.trim();
    if (!trimmed) {
      return { ok: true, text: "" };
    }
    try {
      const parsed = JSON.parse(trimmed);
      const data = options && options.sortKeys ? sortObjectKeys(parsed) : parsed;
      return { ok: true, text: JSON.stringify(data, null, 2) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  }

  /**
   * Highlights exact word/token (or character) differences between two changed
   * lines without modifying the original text.
   * Returns { left: [{ text, changed }], right: [{ text, changed }] }.
   */
  function tokenize(line, mode) {
    if (mode === "char") {
      return Array.from(line);
    }
    return line.match(/(\s+|\w+|[^\s\w]+)/g) || [];
  }

  function computeInlineDiff(leftLine, rightLine, mode) {
    const a = tokenize(leftLine, mode);
    const b = tokenize(rightLine, mode);
    const m = a.length;
    const n = b.length;

    // Guard against huge minified lines so typing stays instant
    if (m * n > 20000) {
      return null;
    }

    const dp = new Array(m + 1);
    for (let i = 0; i <= m; i++) {
      dp[i] = new Int32Array(n + 1);
    }

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    const left = [];
    const right = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        left.push({ text: a[i], changed: false });
        right.push({ text: b[j], changed: false });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        left.push({ text: a[i], changed: true });
        i++;
      } else {
        right.push({ text: b[j], changed: true });
        j++;
      }
    }

    while (i < m) {
      left.push({ text: a[i], changed: true });
      i++;
    }
    while (j < n) {
      right.push({ text: b[j], changed: true });
      j++;
    }

    // Merge neighboring tokens with the same state into one smooth highlight
    const mergeRuns = (tokens) => {
      const merged = [];
      for (const tok of tokens) {
        const last = merged[merged.length - 1];
        if (last && last.changed === tok.changed) {
          last.text += tok.text;
        } else {
          merged.push({ text: tok.text, changed: tok.changed });
        }
      }
      return merged;
    };

    return { left: mergeRuns(left), right: mergeRuns(right) };
  }

  /**
   * Masks common secrets (API keys, tokens, passwords, JWTs, Bearer headers,
   * and email addresses) before sharing a diff.
   * Returns { text, count } where count is the number of redactions made.
   */
  function redactSecrets(text) {
    if (!text) return { text: "", count: 0 };

    let count = 0;
    let out = text;

    const replace = (pattern, replacer) => {
      out = out.replace(pattern, (...args) => {
        const result = typeof replacer === "function" ? replacer(...args) : replacer;
        if (result !== args[0]) count++;
        return result;
      });
    };

    const isAlreadyRedacted = (val) =>
      val === "[REDACTED]" || val === "[REDACTED_EMAIL]";

    // 1. JSON string properties with sensitive key names
    replace(
      /("(?:api[_-]?key|apikey|access[_-]?key|secret|client[_-]?secret|token|auth[_-]?token|password|passwd|pwd|private[_-]?key)"\s*:\s*")([^"]*)(")/gi,
      (match, prefix, val, suffix) => {
        if (!val || isAlreadyRedacted(val)) return match;
        return `${prefix}[REDACTED]${suffix}`;
      }
    );

    // 2. .env / key=value lines with sensitive names
    replace(
      /^(\s*(?:export\s+)?[A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIAL|AUTH)[A-Z0-9_]*\s*=\s*)(["']?)([^"'\r\n]+)\2/gim,
      (match, prefix, quote, val) => {
        const trimmed = val.trim();
        if (!trimmed || isAlreadyRedacted(trimmed)) return match;
        return `${prefix}${quote}[REDACTED]${quote}`;
      }
    );

    // 3. Bearer authorization tokens
    replace(/(Bearer\s+)([A-Za-z0-9._\-]{12,})/gi, (match, prefix, val) => {
      if (isAlreadyRedacted(val)) return match;
      return `${prefix}[REDACTED]`;
    });

    // 4. Common token prefixes (OpenAI, GitHub, AWS, Google, Slack) & JWTs
    replace(
      /\b(?:sk-[A-Za-z0-9_\-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z\-_]{20,}|xox[baprs]-[A-Za-z0-9\-]{16,}|eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,})\b/g,
      () => "[REDACTED]"
    );

    // 5. Email addresses
    replace(
      /\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b/g,
      () => "[REDACTED_EMAIL]"
    );

    return { text: out, count };
  }

  /**
   * Formats diff operations as plain unified text suitable for copying
   * into Slack, PR comments, or emails.
   */
  function formatUnifiedDiffText(ops) {
    return ops
      .filter((op) => op.type !== "collapse")
      .map((op) => {
        const sign = op.type === "add" ? "+" : op.type === "del" ? "-" : " ";
        return `${sign} ${op.text}`;
      })
      .join("\n");
  }

  root.CleanDiff = {
    splitLines,
    computeDiff,
    collapseUnchanged,
    toSideBySideRows,
    countChanges,
    sortObjectKeys,
    formatJson,
    computeInlineDiff,
    redactSecrets,
    formatUnifiedDiffText,
  };
})(window);
