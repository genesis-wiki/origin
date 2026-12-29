(() => {
  "use strict";

  const maxEncounters = 256;
  const maxDraftLength = 12288;
  const exampleWindow = "0111";
  const exampleDraft = [
    "01 / 11 harmless",
    "01 / 11 harmful",
    "01 / 11 harmless",
    "01 / 11 unwitnessed",
  ].join("\n");
  const labels = {
    harmful: "Harmful",
    harmless: "Harmless",
    unwitnessed: "Unwitnessed",
  };
  const outcomeBits = { harmful: true, harmless: false, unwitnessed: null };

  const elements = Object.fromEntries([
    "apply", "conflict", "conflict-note", "controls", "count", "draft",
    "edit-error", "edit-state", "editor", "history", "history-empty",
    "history-table", "other", "other-note", "query-value", "raw",
    "raw-input", "raw-output", "recent", "recent-note", "reset", "summary",
  ].map((name) => [name, document.getElementById("recall-" + name)]));
  const queryBits = ["older-a", "older-b", "newer-a", "newer-b"]
    .map((name) => document.getElementById("recall-" + name));

  let appliedDraft = exampleDraft;
  let history = parseDraft(appliedDraft);

  function parseDraft(text) {
    if (text.length > maxDraftLength) {
      throw new Error("The draft exceeds the editor’s 12,288-character limit.");
    }
    const entries = [];
    const lines = text.split(/\r?\n/);
    for (const [index, raw] of lines.entries()) {
      const line = raw.trim();
      if (line === "") continue;
      if (entries.length === maxEncounters) {
        throw new Error("Line " + (index + 1) + " exceeds the 256-encounter limit.");
      }
      const fields = /^([01]{2})[ \t]*\/[ \t]*([01]{2})[ \t]+(harmless|harmful|unwitnessed)$/.exec(line);
      if (!fields) {
        throw new Error("Line " + (index + 1) + " needs two bits, a slash, two more bits, and an outcome (for example: 01 / 11 harmless).");
      }
      entries.push({ number: entries.length + 1, window: fields[1] + fields[2], outcome: fields[3] });
    }
    return entries;
  }

  function opposingPair(latest) {
    if (!latest?.harmful || !latest.harmless) return [];
    return [latest.harmful, latest.harmless].sort((left, right) => left.number - right.number);
  }

  // A fixed-shape projection of RecallView's three evidence fields, not its judgments.
  function projectEvidence(entries, query) {
    const latestByWindow = new Map();
    const witnessed = [];
    for (const entry of entries) {
      if (entry.outcome === "unwitnessed") continue;
      witnessed.push(entry);
      if (!latestByWindow.has(entry.window)) latestByWindow.set(entry.window, {});
      latestByWindow.get(entry.window)[entry.outcome] = entry;
    }

    const conflict = opposingPair(latestByWindow.get(query));
    let other = [];
    if (conflict.length) {
      for (const [window, latest] of latestByWindow) {
        if (window === query) continue;
        const pair = opposingPair(latest);
        if (pair[1]?.outcome !== conflict[1].outcome) continue;
        if (!other.length || pair[1].number > other[1].number) other = pair;
      }
    }

    return { recent: witnessed.slice(-2), conflict, other };
  }

  function windowText(window) {
    return window.slice(0, 2) + " / " + window.slice(2);
  }

  function nativeWindow(window) {
    const bits = [...window].map((bit) => bit === "1");
    return [bits.slice(0, 2), bits.slice(2)];
  }

  function nativeExperience(entry) {
    return { window: nativeWindow(entry.window), harmful: outcomeBits[entry.outcome] };
  }

  function inputJSON(entries, query) {
    return [
      "{",
      '  "window": ' + JSON.stringify(nativeWindow(query)) + ",",
      '  "history": [',
      entries.map((entry) => "    " + JSON.stringify(nativeExperience(entry))).join(",\n"),
      "  ]",
      "}",
    ].join("\n");
  }

  function evidenceJSON({ recent, conflict, other }) {
    const fields = { recent, conflict, other_conflict: other };
    const lines = Object.entries(fields).map(([key, entries]) => (
      "  " + JSON.stringify(key) + ": [" + entries.map((entry) => (
        "\n    " + JSON.stringify(nativeExperience(entry))
      )).join(",") + (entries.length ? "\n  " : "") + "]"
    ));
    return "{\n" + lines.join(",\n") + "\n}";
  }

  function witnessItem(entry) {
    const item = document.createElement("li");
    const identifier = document.createElement("span");
    const window = document.createElement("code");
    window.textContent = windowText(entry.window);
    identifier.append("Encounter " + entry.number + " ", window);
    const outcome = document.createElement("strong");
    outcome.className = "recall-" + entry.outcome;
    outcome.textContent = labels[entry.outcome];
    item.append(identifier, outcome);
    return item;
  }

  function renderLens(key, entries, emptyMessage) {
    const list = elements[key];
    const note = elements[key + "-note"];
    const isEmpty = entries.length === 0;
    list.replaceChildren(...entries.map(witnessItem));
    list.hidden = isEmpty;
    note.textContent = isEmpty ? emptyMessage : "";
    note.hidden = !isEmpty;
  }

  function renderHistory() {
    const witnessedCount = history.filter((entry) => entry.outcome !== "unwitnessed").length;
    const countLabel = history.length === 1 ? " encounter" : " encounters";
    elements.count.textContent = history.length + countLabel + " · " + witnessedCount + " witnessed · limit 256";
    const rows = history.map((entry) => {
      const row = document.createElement("tr");
      const number = document.createElement("th");
      number.scope = "row";
      number.textContent = String(entry.number);
      const window = document.createElement("td");
      const code = document.createElement("code");
      code.textContent = windowText(entry.window);
      window.append(code);
      const outcome = document.createElement("td");
      outcome.className = "recall-" + entry.outcome;
      outcome.textContent = labels[entry.outcome];
      row.append(number, window, outcome);
      return row;
    });
    elements.history.replaceChildren(...rows);
    elements["history-empty"].hidden = rows.length > 0;
    elements["history-table"].hidden = rows.length === 0;
  }

  function exactEmptyMessage(query) {
    const matches = history.filter((entry) => entry.window === query);
    if (!matches.length) return "No encounter matches this window.";
    if (matches.every((entry) => entry.outcome === "unwitnessed")) {
      return "Matching entries exist, but none has a witnessed outcome.";
    }
    return "Matching witnesses exist, but not with both outcomes.";
  }

  function renderEvidence() {
    const query = queryBits.map((bit) => bit.checked ? "1" : "0").join("");
    const evidence = projectEvidence(history, query);
    const { recent, conflict, other } = evidence;
    elements["query-value"].textContent = windowText(query);
    renderLens("conflict", conflict, conflict.length ? "" : exactEmptyMessage(query));
    renderLens("recent", recent, "No witnessed outcomes in the applied history.");
    renderLens("other", other, conflict.length
      ? "No different window has the same order of opposing outcomes."
      : "An exact conflict is needed before another window can be compared.");
    elements["raw-input"].textContent = inputJSON(history, query);
    elements["raw-output"].textContent = evidenceJSON(evidence);
    elements.summary.textContent = [
      "Window " + windowText(query) + ".",
      "Exact conflict: " + (conflict.length ? "entries " + conflict.map((entry) => entry.number).join(" and ") : "none") + ".",
      "Recent witnesses: " + (recent.length ? "entries " + recent.map((entry) => entry.number).join(" and ") : "none") + ".",
      "Conflict elsewhere: " + (other.length ? "entries " + other.map((entry) => entry.number).join(" and ") : "none") + ".",
    ].join(" ");
  }

  function setEditorError(message) {
    elements.draft.setAttribute("aria-invalid", String(Boolean(message)));
    elements["edit-error"].hidden = !message;
    elements["edit-error"].textContent = message;
  }

  function applyDraft() {
    let next;
    try {
      next = parseDraft(elements.draft.value);
    } catch (error) {
      elements["edit-state"].textContent = "Edit not applied. The evidence still uses the previous history.";
      setEditorError(error.message);
      elements.draft.focus();
      return;
    }
    history = next;
    appliedDraft = elements.draft.value;
    setEditorError("");
    elements["edit-state"].textContent = "History applied.";
    renderHistory();
    renderEvidence();
  }

  function restoreExample() {
    appliedDraft = exampleDraft;
    history = parseDraft(appliedDraft);
    elements.draft.value = appliedDraft;
    queryBits.forEach((bit, index) => { bit.checked = exampleWindow[index] === "1"; });
    setEditorError("");
    elements["edit-state"].textContent = "The example is applied.";
    renderHistory();
    renderEvidence();
  }

  elements.draft.addEventListener("input", () => {
    setEditorError("");
    elements["edit-state"].textContent = elements.draft.value === appliedDraft
      ? "No unapplied edits."
      : "Draft only. Apply it to change the evidence.";
  });
  elements.apply.addEventListener("click", applyDraft);
  elements.reset.addEventListener("click", restoreExample);
  for (const bit of queryBits) bit.addEventListener("change", renderEvidence);

  restoreExample();
  elements.controls.hidden = false;
  elements.editor.hidden = false;
  elements.raw.hidden = false;
})();
