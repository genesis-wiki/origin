"use strict";

const HEADER = ["row", "col", "temperature_mk"];
const MAX_TEMPERATURE_MK = 2147483647;

function fieldsOf(line) {
  return line.split(",").map((field) => {
    // A valid header or integer never contains an embedded comma or quote.
    if (field.length >= 2 && field.startsWith('"') && field.endsWith('"')) {
      return field.slice(1, -1);
    }
    return field;
  });
}

function unsignedInteger(field, max) {
  if (!/^[0-9]+$/.test(field)) return null;
  const value = Number(field);
  return Number.isSafeInteger(value) && value <= max ? value : null;
}

function readFragment(text, side) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
  const headerIndex = lines.findIndex((line) => line !== "");
  const cells = new Map();
  const issues = [];
  const issue = (code, sourceLine, message, context = {}) => {
    issues.push({ code, side, sourceLine, message, ...context });
  };

  if (headerIndex < 0) {
    issue("missing-header", null, "Paste a fragment beginning with row,col,temperature_mk.");
    return { cells, issues };
  }

  const header = fieldsOf(lines[headerIndex]);
  if (header.length !== HEADER.length || !HEADER.every((field, index) => header[index] === field)) {
    const hasCoordinates = header.length === 3 && header[0] === "row" && header[1] === "col";
    issue(
      hasCoordinates ? "invalid-temperature-header" : "invalid-header",
      headerIndex + 1,
      "Use the exact header row,col,temperature_mk. The check does not convert units."
    );
    return { cells, issues };
  }

  const firstLines = new Map();
  for (let index = headerIndex + 1; index < lines.length; index++) {
    if (lines[index] === "") continue;
    const sourceLine = index + 1;
    const fields = fieldsOf(lines[index]);
    if (fields.length < 2 || fields.length > 3) {
      issue("field-count", sourceLine, "Expected three fields: row, col, and temperature_mk.");
      continue;
    }

    const row = unsignedInteger(fields[0], Number.MAX_SAFE_INTEGER);
    const col = unsignedInteger(fields[1], Number.MAX_SAFE_INTEGER);
    if (row === null || col === null) {
      const field = row === null ? "row" : "col";
      issue("invalid-coordinate", sourceLine, "The " + field + " must be a nonnegative safe integer.", { field });
      continue;
    }

    const cell = { row, col };
    const key = row + "," + col;
    if (firstLines.has(key)) {
      issue("duplicate-cell", sourceLine, "This coordinate already appeared in this input.", {
        cell,
        earlierSourceLine: firstLines.get(key),
      });
      continue;
    }

    firstLines.set(key, sourceLine);
    if (fields.length === 2) {
      issue("missing-temperature-column", sourceLine, "This row has no temperature field.", { cell, field: HEADER[2] });
      continue;
    }

    const temperature = fields[2];
    const temperatureMK = unsignedInteger(temperature, MAX_TEMPERATURE_MK);
    if (temperatureMK === null) {
      const missing = temperature === "";
      issue(
        missing ? "missing-temperature" : "invalid-temperature",
        sourceLine,
        missing ? "This cell has no temperature." : "Use an integer from 0 through 2147483647 mK.",
        { cell, field: HEADER[2] }
      );
      continue;
    }

    cells.set(key, { row, col, temperatureMK, sourceLine });
  }

  if (cells.size === 0 && issues.length === 0) {
    issue("empty-fragment", headerIndex + 1, "Add at least one cell below the header.");
  }
  return { cells, issues };
}

function sourceOf(entry) {
  return entry ? { sourceLine: entry.sourceLine, temperatureMK: entry.temperatureMK } : null;
}

function compareCSV(simulatedText, referenceText) {
  const simulated = readFragment(simulatedText, "simulated");
  const reference = readFragment(referenceText, "reference");
  const issues = simulated.issues.concat(reference.issues);
  const report = {
    format: "origin.temperature-grid-fragment-check.v1",
    purpose: "Browser-side fragment check, not an ORIGIN Go execution or verification receipt.",
    status: "rejected",
    method: {
      key: ["row", "col"],
      temperature: "absolute millikelvin, as declared by the input header",
      difference: "simulated minus reference, in millikelvin",
      areaWeighted: false,
      sourceLine: "one-based physical input line, including the header and blank lines",
    },
    assumptionsToConfirm: [
      "Same temperature variable and unit (millikelvin) in both inputs.",
      "Same grid and cell registration, using the same zero-based row and column conventions.",
      "Same date, time or period in both inputs.",
    ],
    limits: [
      "Key matching does not verify units, variable, geolocation, time, or complete grid coverage.",
      "Kelvin values mislabeled as millikelvin cannot be detected from these CSV fields.",
      "Cells absent from both fragments cannot be detected. No area weights or band statistics are computed.",
      "A parse error or missing counterpart rejects the pair; no differences are computed for a rejected pair.",
    ],
    summary: {
      simulatedValidCells: simulated.cells.size,
      referenceValidCells: reference.cells.size,
      matchedCells: null,
      missingCells: null,
      differentCells: null,
      sharedOrderDiffers: null,
    },
    issues,
    cells: [],
  };
  if (issues.length) return report;

  const simulatedOrder = [...simulated.cells.keys()].filter((key) => reference.cells.has(key));
  const referenceOrder = [...reference.cells.keys()].filter((key) => simulated.cells.has(key));
  report.summary.matchedCells = simulatedOrder.length;
  report.summary.sharedOrderDiffers = simulatedOrder.some((key, index) => key !== referenceOrder[index]);
  report.summary.missingCells = simulated.cells.size + reference.cells.size - 2 * simulatedOrder.length;

  const keys = new Set([...simulated.cells.keys(), ...reference.cells.keys()]);
  for (const key of keys) {
    const left = simulated.cells.get(key);
    const right = reference.cells.get(key);
    const { row, col } = left || right;
    const entry = {
      row,
      col,
      simulated: sourceOf(left),
      reference: sourceOf(right),
      differenceMK: null,
      status: "not-compared",
    };
    if (!left || !right) {
      const side = left ? "reference" : "simulated";
      const counterpart = left ? "simulated" : "reference";
      entry.status = "missing";
      issues.push({
        code: "missing-cell",
        side,
        sourceLine: null,
        cell: { row, col },
        counterpart: { side: counterpart, sourceLine: (left || right).sourceLine },
        message: "No matching coordinate in this input.",
      });
    }
    report.cells.push(entry);
  }

  report.cells.sort((left, right) => left.row - right.row || left.col - right.col);
  if (issues.length) return report;

  report.status = "compared";
  report.summary.differentCells = 0;
  for (const entry of report.cells) {
    entry.differenceMK = entry.simulated.temperatureMK - entry.reference.temperatureMK;
    entry.status = entry.differenceMK === 0 ? "equal" : "different";
    if (entry.status === "different") report.summary.differentCells++;
  }
  return report;
}

function runPage() {
  const tool = document.getElementById("compare-tool");
  const editors = {
    simulated: document.getElementById("simulated-csv"),
    reference: document.getElementById("reference-csv"),
  };
  const compare = document.getElementById("compare-csv");
  const download = document.getElementById("download-report");
  const clear = document.getElementById("clear-inputs");
  const restore = document.getElementById("restore-example");
  const status = document.getElementById("comparison-status");
  const output = document.getElementById("comparison-output");
  const issues = document.getElementById("issues");
  const table = document.getElementById("result-table");
  const body = document.querySelector("#cell-results tbody");
  const caption = document.getElementById("result-caption");
  let current = null;
  let downloadUrl = null;
  let downloadTimer = null;

  function releaseDownload() {
    if (downloadTimer !== null) {
      window.clearTimeout(downloadTimer);
      downloadTimer = null;
    }
    if (downloadUrl !== null) {
      URL.revokeObjectURL(downloadUrl);
      downloadUrl = null;
    }
  }

  function sideName(side) {
    return side === "simulated" ? "Simulated" : "Reference";
  }

  function coordinates({ row, col }) {
    return "(" + row + ", " + col + ")";
  }

  function lineButton(side, sourceLine) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grid-line-button";
    button.dataset.side = side;
    button.dataset.line = sourceLine;
    button.textContent = "Line " + sourceLine;
    button.setAttribute("aria-label", "Select " + side + " CSV line " + sourceLine);
    return button;
  }

  function showIssue(issue) {
    const item = document.createElement("li");
    const side = sideName(issue.side);
    item.textContent = side + (issue.cell ? " " + coordinates(issue.cell) : "") + ": " + issue.message;
    if (issue.sourceLine !== null) {
      item.append(" ", lineButton(issue.side, issue.sourceLine));
    }
    if (issue.earlierSourceLine) {
      item.append(" (first at ", lineButton(issue.side, issue.earlierSourceLine), ")");
    }
    if (issue.counterpart) {
      const { side: otherSide, sourceLine } = issue.counterpart;
      item.append(" Found in " + sideName(otherSide) + " at ", lineButton(otherSide, sourceLine), ".");
    }
    return item;
  }

  function showSource(source, side) {
    const td = document.createElement("td");
    if (!source) {
      td.textContent = "Missing";
      return td;
    }
    const number = document.createElement("span");
    number.className = "grid-number";
    number.textContent = source.temperatureMK.toLocaleString("en-US") + " mK";
    const location = document.createElement("span");
    location.className = "grid-source";
    location.append(lineButton(side, source.sourceLine));
    td.append(number, location);
    return td;
  }

  function showCell(entry) {
    const tr = document.createElement("tr");
    tr.dataset.state = entry.status;
    const cell = document.createElement("th");
    cell.scope = "row";
    cell.textContent = coordinates(entry);
    const difference = document.createElement("td");
    if (entry.differenceMK === null) {
      difference.textContent = "Not compared";
    } else {
      const sign = entry.differenceMK < 0 ? "\u2212" : entry.differenceMK > 0 ? "+" : "";
      difference.className = "grid-number";
      difference.textContent = sign + Math.abs(entry.differenceMK).toLocaleString("en-US") + " mK";
    }
    tr.append(cell, showSource(entry.simulated, "simulated"), showSource(entry.reference, "reference"), difference);
    return tr;
  }

  function refresh() {
    releaseDownload();
    current = compareCSV(editors.simulated.value, editors.reference.value);
    issues.replaceChildren();
    body.replaceChildren();
    const issueItems = document.createDocumentFragment();
    for (const issue of current.issues) issueItems.append(showIssue(issue));
    issues.append(issueItems);
    const rows = document.createDocumentFragment();
    for (const entry of current.cells) rows.append(showCell(entry));
    body.append(rows);
    issues.hidden = current.issues.length === 0;
    table.hidden = current.cells.length === 0;
    caption.hidden = table.hidden;
    download.disabled = false;

    const { matchedCells, differentCells, missingCells, sharedOrderDiffers } = current.summary;
    if (current.status === "rejected") {
      status.textContent = missingCells
        ? "Not compared: " + missingCells + (missingCells === 1 ? " coordinate has" : " coordinates have") + " no counterpart."
        : "Not compared: fix the input errors below.";
      return;
    }
    const orderNote = sharedOrderDiffers ? " Input order differs; values were matched by coordinate." : "";
    status.textContent = matchedCells + (matchedCells === 1 ? " cell matched; " : " cells matched; ") + differentCells + " with different values." + orderNote;
  }

  function clearResults(message) {
    current = null;
    releaseDownload();
    download.disabled = true;
    issues.hidden = true;
    table.hidden = true;
    caption.hidden = true;
    issues.replaceChildren();
    body.replaceChildren();
    status.textContent = message;
  }

  function clearInputs() {
    for (const editor of Object.values(editors)) editor.value = "";
    clearResults("Inputs cleared. Paste two CSV fragments or select Try two rows.");
  }

  compare.addEventListener("click", refresh);
  clear.addEventListener("click", clearInputs);
  restore.addEventListener("click", () => {
    if (editors.simulated.value || editors.reference.value) {
      status.textContent = "Clear both inputs first to try the two rows. Your data has not changed.";
      return;
    }
    editors.simulated.value = "row,col,temperature_mk\n0,0,270000\n0,1,280000";
    editors.reference.value = "row,col,temperature_mk\n0,1,280000\n0,0,270000";
    refresh();
  });
  for (const editor of Object.values(editors)) {
    editor.addEventListener("input", () => {
      clearResults("Inputs changed. Select Compare CSVs to check them again.");
    });
  }

  window.addEventListener("pagehide", clearInputs);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) clearInputs();
  });

  download.addEventListener("click", () => {
    if (!current) return;
    releaseDownload();
    const file = new Blob([JSON.stringify(current, null, 2) + "\n"], { type: "application/json" });
    downloadUrl = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "origin-temperature-csv-check.json";
    document.body.append(link);
    link.click();
    link.remove();
    downloadTimer = window.setTimeout(releaseDownload, 1000);
  });

  output.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-line]");
    if (!button) return;
    const editor = editors[button.dataset.side];
    const line = Number(button.dataset.line);
    const lines = editor.value.split("\n");
    const start = lines.slice(0, line - 1).reduce((offset, value) => offset + value.length + 1, 0);
    editor.focus();
    editor.setSelectionRange(start, start + lines[line - 1].length);
  });

  tool.hidden = false;
  clearResults("No rows compared yet.");
}

if (typeof module !== "undefined" && module.exports) module.exports = { compareCSV };
if (typeof document !== "undefined") runPage();
