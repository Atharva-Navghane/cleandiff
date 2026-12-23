/*
 * app.js — The "glue" between index.html (what you see) and diff.js (the logic).
 *
 * All user text is inserted with textContent (never innerHTML) so pasted HTML
 * or scripts can never execute inside the page.
 */

(function () {
  "use strict";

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

  const SAMPLE_LEFT = `{"region":"ap-south-1","app":"cleandiff","debug":true,"version":"1.0.0","features":{"export":false,"sideBySide":true}}`;

  const SAMPLE_RIGHT = `{
  "app": "cleandiff",
  "version": "1.1.0",
  "debug": false,
  "region": "ap-south-1",
  "features": {
    "sideBySide": true,
    "export": true,
    "redactSecrets": true
  }
}`;

  const leftInput = document.getElementById("left-input");
  const rightInput = document.getElementById("right-input");
  const leftCount = document.getElementById("left-count");
  const rightCount = document.getElementById("right-count");
  const diffSummary = document.getElementById("diff-summary");
  const diffOutput = document.getElementById("diff-output");
  const statusBar = document.getElementById("status-bar");
  const formatJsonBtn = document.getElementById("format-json-btn");
  const sortJsonBtn = document.getElementById("sort-json-btn");
  const redactBtn = document.getElementById("redact-btn");
  const copyDiffBtn = document.getElementById("copy-diff-btn");
  const exportDiffBtn = document.getElementById("export-diff-btn");
  const shareLinkBtn = document.getElementById("share-link-btn");
  const optWhitespace = document.getElementById("opt-whitespace");
  const optCase = document.getElementById("opt-case");
  const optCollapse = document.getElementById("opt-collapse");
  const optChar = document.getElementById("opt-char");
  const leftFileInput = document.getElementById("left-file");
  const rightFileInput = document.getElementById("right-file");
  const uploadButtons = document.querySelectorAll(".pane-file-btn");
  const panes = document.querySelectorAll(".pane");
  const sampleBtn = document.getElementById("sample-btn");
  const swapBtn = document.getElementById("swap-btn");
  const clearBtn = document.getElementById("clear-btn");
  const themeToggle = document.getElementById("theme-toggle");
  const guideBtn = document.getElementById("guide-btn");
  const guideDialog = document.getElementById("guide-dialog");
  const guideClose = document.getElementById("guide-close");
  const viewButtons = document.querySelectorAll(".segmented-btn");

  let viewMode = "split";
  let lastOps = [];

  function showStatus(message, isError) {
    if (!message) {
      statusBar.hidden = true;
      statusBar.textContent = "";
      statusBar.classList.remove("is-error");
      return;
    }
    statusBar.hidden = false;
    statusBar.textContent = message;
    statusBar.classList.toggle("is-error", Boolean(isError));
  }

  function applyJsonTransform(sortKeys) {
    const leftRes = formatJson(leftInput.value, { sortKeys });
    const rightRes = formatJson(rightInput.value, { sortKeys });
    const errors = [];

    if (leftRes.ok) {
      leftInput.value = leftRes.text;
    } else {
      errors.push(`Original: ${leftRes.error}`);
    }

    if (rightRes.ok) {
      rightInput.value = rightRes.text;
    } else {
      errors.push(`Modified: ${rightRes.error}`);
    }

    if (errors.length > 0) {
      showStatus(`Invalid JSON — ${errors.join(" | ")}`, true);
    } else if (!leftInput.value && !rightInput.value) {
      showStatus("", false);
    } else {
      showStatus(
        sortKeys ? "Formatted JSON and sorted keys." : "Formatted JSON.",
        false
      );
    }

    update();
  }

  function formatLineCount(text) {
    const n = splitLines(text).length;
    return n === 1 ? "1 line" : `${n} lines`;
  }

  function makeCell(className, text, options) {
    const td = document.createElement("td");
    td.className = className;
    if (options && options.ariaHidden) {
      td.setAttribute("aria-hidden", "true");
    }
    if (options && options.srPrefix) {
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = options.srPrefix;
      td.appendChild(sr);
      td.appendChild(document.createTextNode(text));
    } else {
      td.textContent = text;
    }
    return td;
  }

  function makeTokenCell(className, tokens, highlightClass, srPrefix) {
    const td = document.createElement("td");
    td.className = className;
    if (srPrefix) {
      const sr = document.createElement("span");
      sr.className = "sr-only";
      sr.textContent = srPrefix;
      td.appendChild(sr);
    }
    if (!tokens || tokens.length === 0) {
      td.appendChild(document.createTextNode(" "));
      return td;
    }
    for (const part of tokens) {
      if (part.changed) {
        const span = document.createElement("span");
        span.className = highlightClass;
        span.textContent = part.text;
        td.appendChild(span);
      } else {
        td.appendChild(document.createTextNode(part.text));
      }
    }
    return td;
  }

  function renderSummary(stats, hasInput) {
    diffSummary.textContent = "";

    if (!hasInput) {
      const span = document.createElement("span");
      span.className = "summary-empty";
      span.textContent = "Paste content above or load a sample";
      diffSummary.appendChild(span);
      return;
    }

    if (stats.added === 0 && stats.removed === 0) {
      const span = document.createElement("span");
      span.className = "stat-same";
      span.textContent = `No differences (${stats.unchanged} unchanged)`;
      diffSummary.appendChild(span);
      return;
    }

    const addEl = document.createElement("span");
    addEl.className = "stat-add";
    addEl.textContent = `+${stats.added} added`;

    const delEl = document.createElement("span");
    delEl.className = "stat-del";
    delEl.textContent = `-${stats.removed} removed`;

    const sameEl = document.createElement("span");
    sameEl.className = "stat-same";
    sameEl.textContent = `${stats.unchanged} unchanged`;

    diffSummary.append(addEl, delEl, sameEl);
  }

  function renderUnified(ops) {
    const table = document.createElement("table");
    table.className = "diff-table";
    table.setAttribute("aria-label", "Unified diff");
    const tbody = document.createElement("tbody");

    for (const op of ops) {
      const tr = document.createElement("tr");

      if (op.type === "collapse") {
        const td = document.createElement("td");
        td.colSpan = 4;
        td.className = "diff-collapse";
        td.textContent = `⋯ ${op.count} unchanged ${op.count === 1 ? "line" : "lines"} hidden`;
        tr.appendChild(td);
        tbody.appendChild(tr);
        continue;
      }

      if (op.type === "add") tr.className = "is-add";
      if (op.type === "del") tr.className = "is-del";

      const sign = op.type === "add" ? "+" : op.type === "del" ? "-" : " ";
      const srPrefix =
        op.type === "add" ? "Added: " : op.type === "del" ? "Removed: " : "";
      const oldNum = op.oldLine !== null ? String(op.oldLine) : "";
      const newNum = op.newLine !== null ? String(op.newLine) : "";

      tr.append(
        makeCell("diff-num", oldNum),
        makeCell("diff-num", newNum),
        makeCell("diff-sign", sign, { ariaHidden: true }),
        makeCell("diff-code", op.text || " ", srPrefix ? { srPrefix } : null)
      );
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    return table;
  }

  function renderSplit(ops) {
    const rows = toSideBySideRows(ops);
    const grid = document.createElement("div");
    grid.className = "split-grid";

    const leftPane = document.createElement("div");
    leftPane.className = "split-pane";
    leftPane.setAttribute("role", "region");
    leftPane.setAttribute("aria-label", "Original diff pane");
    leftPane.tabIndex = 0;
    const leftTable = document.createElement("table");
    leftTable.className = "diff-table";
    leftTable.setAttribute("aria-label", "Original lines");
    const leftBody = document.createElement("tbody");

    const rightPane = document.createElement("div");
    rightPane.className = "split-pane";
    rightPane.setAttribute("role", "region");
    rightPane.setAttribute("aria-label", "Modified diff pane");
    rightPane.tabIndex = 0;
    const rightTable = document.createElement("table");
    rightTable.className = "diff-table";
    rightTable.setAttribute("aria-label", "Modified lines");
    const rightBody = document.createElement("tbody");

    for (const row of rows) {
      if (row.left && row.left.type === "collapse") {
        const label = `⋯ ${row.left.count} unchanged ${row.left.count === 1 ? "line" : "lines"} hidden`;
        const ltr = document.createElement("tr");
        const ltd = document.createElement("td");
        ltd.colSpan = 3;
        ltd.className = "diff-collapse";
        ltd.textContent = label;
        ltr.appendChild(ltd);
        leftBody.appendChild(ltr);

        const rtr = document.createElement("tr");
        const rtd = document.createElement("td");
        rtd.colSpan = 3;
        rtd.className = "diff-collapse";
        rtd.textContent = label;
        rtr.appendChild(rtd);
        rightBody.appendChild(rtr);
        continue;
      }

      const hasPairChange =
        row.left &&
        row.right &&
        row.left.type === "del" &&
        row.right.type === "add";
      const inline = hasPairChange
        ? computeInlineDiff(
            row.left.text,
            row.right.text,
            optChar.checked ? "char" : "word"
          )
        : null;

      // Left row (Original)
      const ltr = document.createElement("tr");
      if (row.left) {
        const isDel = row.left.type === "del";
        const state = isDel ? " is-del" : "";
        const sign = isDel ? "-" : " ";
        const srPrefix = isDel ? "Removed: " : "";
        ltr.append(
          makeCell(`diff-num${state}`, String(row.left.oldLine)),
          makeCell(`diff-sign${state}`, sign, { ariaHidden: true }),
          inline
            ? makeTokenCell(`diff-code${state}`, inline.left, "tok-del", srPrefix)
            : makeCell(
                `diff-code${state}`,
                row.left.text || " ",
                srPrefix ? { srPrefix } : null
              )
        );
      } else {
        ltr.append(
          makeCell("diff-num is-empty", "", { ariaHidden: true }),
          makeCell("diff-sign is-empty", "", { ariaHidden: true }),
          makeCell("diff-code is-empty", "", { ariaHidden: true })
        );
      }
      leftBody.appendChild(ltr);

      // Right row (Modified)
      const rtr = document.createElement("tr");
      if (row.right) {
        const isAdd = row.right.type === "add";
        const state = isAdd ? " is-add" : "";
        const sign = isAdd ? "+" : " ";
        const srPrefix = isAdd ? "Added: " : "";
        rtr.append(
          makeCell(`diff-num${state}`, String(row.right.newLine)),
          makeCell(`diff-sign${state}`, sign, { ariaHidden: true }),
          inline
            ? makeTokenCell(`diff-code${state}`, inline.right, "tok-add", srPrefix)
            : makeCell(
                `diff-code${state}`,
                row.right.text || " ",
                srPrefix ? { srPrefix } : null
              )
        );
      } else {
        rtr.append(
          makeCell("diff-num is-empty", "", { ariaHidden: true }),
          makeCell("diff-sign is-empty", "", { ariaHidden: true }),
          makeCell("diff-code is-empty", "", { ariaHidden: true })
        );
      }
      rightBody.appendChild(rtr);
    }

    leftTable.appendChild(leftBody);
    rightTable.appendChild(rightBody);
    leftPane.appendChild(leftTable);
    rightPane.appendChild(rightTable);

    // Keep horizontal scrolling synced between left and right panes
    let syncingScroll = false;
    const syncScroll = (from, to) => {
      from.addEventListener("scroll", () => {
        if (syncingScroll) return;
        syncingScroll = true;
        to.scrollLeft = from.scrollLeft;
        syncingScroll = false;
      });
    };
    syncScroll(leftPane, rightPane);
    syncScroll(rightPane, leftPane);

    grid.append(leftPane, rightPane);
    return grid;
  }

  function update() {
    const leftText = leftInput.value;
    const rightText = rightInput.value;

    leftCount.textContent = formatLineCount(leftText);
    rightCount.textContent = formatLineCount(rightText);

    const hasInput = leftText.length > 0 || rightText.length > 0;
    const ops = computeDiff(leftText, rightText, {
      ignoreWhitespace: optWhitespace.checked,
      ignoreCase: optCase.checked,
    });
    const stats = countChanges(ops);
    const displayOps = optCollapse.checked ? collapseUnchanged(ops, 2) : ops;
    lastOps = ops;

    copyDiffBtn.hidden = !hasInput;
    exportDiffBtn.hidden = !hasInput;
    shareLinkBtn.hidden = !hasInput;
    renderSummary(stats, hasInput);

    diffOutput.textContent = "";
    if (!hasInput) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      const p = document.createElement("p");
      p.textContent = "Nothing to compare yet.";
      empty.appendChild(p);
      diffOutput.appendChild(empty);
      return;
    }

    const table =
      viewMode === "split" ? renderSplit(displayOps) : renderUnified(displayOps);
    diffOutput.appendChild(table);
  }

  function setTheme(theme) {
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);
    themeToggle.textContent = isDark ? "Light" : "Dark";
    themeToggle.setAttribute("aria-pressed", String(isDark));
    themeToggle.setAttribute(
      "aria-label",
      isDark ? "Use light theme" : "Use dark theme"
    );
    try {
      localStorage.setItem("cleandiff-theme", theme);
    } catch (_) {
      // Ignore storage errors in restricted contexts
    }
  }

  // Restore saved theme preference
  try {
    const saved = localStorage.getItem("cleandiff-theme");
    if (saved === "dark" || saved === "light") setTheme(saved);
  } catch (_) {}

  // Event listeners
  leftInput.addEventListener("input", () => {
    showStatus("", false);
    update();
  });
  rightInput.addEventListener("input", () => {
    showStatus("", false);
    update();
  });

  formatJsonBtn.addEventListener("click", () => applyJsonTransform(false));
  sortJsonBtn.addEventListener("click", () => applyJsonTransform(true));

  redactBtn.addEventListener("click", () => {
    const leftRes = redactSecrets(leftInput.value);
    const rightRes = redactSecrets(rightInput.value);
    const total = leftRes.count + rightRes.count;

    leftInput.value = leftRes.text;
    rightInput.value = rightRes.text;

    if (total === 0) {
      showStatus("No secrets detected.", false);
    } else {
      showStatus(
        total === 1 ? "Redacted 1 secret." : `Redacted ${total} secrets.`,
        false
      );
    }

    update();
  });

  // URL-fragment share link helpers (100% browser-only, no server)
  function bytesToBase64Url(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function base64UrlToBytes(b64url) {
    const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function encodeSharePayload(payload) {
    const raw = new TextEncoder().encode(JSON.stringify(payload));
    if (typeof CompressionStream === "function") {
      const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const buf = await new Response(stream).arrayBuffer();
      return "z." + bytesToBase64Url(new Uint8Array(buf));
    }
    return "p." + bytesToBase64Url(raw);
  }

  async function decodeSharePayload(encoded) {
    const dot = encoded.indexOf(".");
    if (dot === -1) return null;
    const mode = encoded.slice(0, dot);
    const bytes = base64UrlToBytes(encoded.slice(dot + 1));
    let rawBytes = bytes;
    if (mode === "z" && typeof DecompressionStream === "function") {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (mode !== "p") {
      return null;
    }
    return JSON.parse(new TextDecoder().decode(rawBytes));
  }

  function loadFileInto(side, file) {
    if (!file) return;
    const target = side === "left" ? leftInput : rightInput;
    file
      .text()
      .then((text) => {
        target.value = text;
        showStatus(`Loaded ${file.name} locally.`, false);
        update();
      })
      .catch(() => {
        showStatus(`Could not read ${file.name}.`, true);
      });
  }

  copyDiffBtn.addEventListener("click", async () => {
    const text = formatUnifiedDiffText(lastOps);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showStatus("Copied diff to clipboard.", false);
    } catch (_) {
      showStatus("Could not copy automatically — select the diff to copy.", true);
    }
  });

  exportDiffBtn.addEventListener("click", () => {
    const text = formatUnifiedDiffText(lastOps);
    if (!text) return;
    const blob = new Blob([text + "\n"], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cleandiff.diff";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showStatus("Downloaded cleandiff.diff.", false);
  });

  shareLinkBtn.addEventListener("click", async () => {
    try {
      const token = await encodeSharePayload({
        l: leftInput.value,
        r: rightInput.value,
      });
      const baseUrl = window.location.href.split("#")[0];
      const shareUrl = `${baseUrl}#d=${token}`;
      window.history.replaceState(null, "", `#d=${token}`);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        showStatus(
          "Share link copied (stored in URL fragment — redact secrets first if sensitive).",
          false
        );
      } else {
        showStatus("Share link ready in the address bar.", false);
      }
    } catch (_) {
      showStatus("Could not create share link.", true);
    }
  });

  for (const checkbox of [optWhitespace, optCase, optCollapse, optChar]) {
    checkbox.addEventListener("change", update);
    checkbox.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        checkbox.checked = !checkbox.checked;
        update();
      }
    });
  }

  for (const btn of uploadButtons) {
    btn.addEventListener("click", () => {
      const side = btn.dataset.upload;
      (side === "left" ? leftFileInput : rightFileInput).click();
    });
  }

  leftFileInput.addEventListener("change", () => {
    loadFileInto("left", leftFileInput.files[0]);
    leftFileInput.value = "";
  });

  rightFileInput.addEventListener("change", () => {
    loadFileInto("right", rightFileInput.files[0]);
    rightFileInput.value = "";
  });

  for (const pane of panes) {
    const side = pane.dataset.side;
    pane.addEventListener("dragover", (event) => {
      event.preventDefault();
      pane.classList.add("is-dragover");
    });
    pane.addEventListener("dragleave", () => {
      pane.classList.remove("is-dragover");
    });
    pane.addEventListener("drop", (event) => {
      event.preventDefault();
      pane.classList.remove("is-dragover");
      const file = event.dataTransfer && event.dataTransfer.files[0];
      loadFileInto(side, file);
    });
  }

  for (const btn of viewButtons) {
    btn.addEventListener("click", () => {
      viewMode = btn.dataset.view;
      for (const other of viewButtons) {
        const active = other === btn;
        other.classList.toggle("is-active", active);
        other.setAttribute("aria-pressed", String(active));
      }
      update();
    });
  }

  sampleBtn.addEventListener("click", () => {
    leftInput.value = SAMPLE_LEFT;
    rightInput.value = SAMPLE_RIGHT;
    showStatus("", false);
    update();
  });

  swapBtn.addEventListener("click", () => {
    const temp = leftInput.value;
    leftInput.value = rightInput.value;
    rightInput.value = temp;
    showStatus("", false);
    update();
  });

  clearBtn.addEventListener("click", () => {
    leftInput.value = "";
    rightInput.value = "";
    showStatus("", false);
    update();
  });

  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    setTheme(current === "dark" ? "light" : "dark");
  });

  guideBtn.addEventListener("click", () => {
    guideDialog.showModal();
  });

  guideClose.addEventListener("click", () => {
    guideDialog.close();
  });

  // Close dialog when clicking outside the card
  guideDialog.addEventListener("click", (event) => {
    if (event.target === guideDialog) {
      guideDialog.close();
    }
  });

  // Keyboard shortcuts: '?' opens Guide, Ctrl/Cmd+Shift+C copies diff
  document.addEventListener("keydown", (event) => {
    const tag = document.activeElement && document.activeElement.tagName;
    const isTyping = tag === "TEXTAREA" || tag === "INPUT";

    if (event.key === "?" && !isTyping && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (guideDialog.open) guideDialog.close();
      else guideDialog.showModal();
      return;
    }

    if (
      (event.ctrlKey || event.metaKey) &&
      event.shiftKey &&
      event.key.toLowerCase() === "c" &&
      !copyDiffBtn.hidden
    ) {
      event.preventDefault();
      copyDiffBtn.click();
    }
  });

  // Load shared state from URL #d=... fragment if present
  if (window.location.hash.startsWith("#d=")) {
    const token = window.location.hash.slice(3);
    decodeSharePayload(token)
      .then((data) => {
        if (data && typeof data.l === "string" && typeof data.r === "string") {
          leftInput.value = data.l;
          rightInput.value = data.r;
          showStatus("Loaded diff from share link.", false);
          update();
        }
      })
      .catch(() => {
        showStatus("Share link could not be decoded.", true);
      });
  }

  update();
})();
