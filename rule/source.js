(() => {
  "use strict";

  const sourceLimit = 16384;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

  function queueRule(arrivals, capacity) {
    return `# origin-world: task-v1

def advance(frame):
    arrivals = ${arrivals}
    capacity = ${capacity}
    phase = frame["phase"]
    if phase == "initial":
        waiting = 0
    else:
        waiting = frame["state"]["waiting"]
        if phase == "step":
            waiting = waiting + arrivals - capacity
            if waiting < 0:
                waiting = 0
    return {
        "state": {"waiting": waiting},
        "view": {"waiting": waiting},
        "actions": ["tick"],
        "done": False,
    }
`;
  }

  function validateText(text, label) {
    if (text.startsWith("\uFEFF")) {
      throw new Error(`${label} source must be UTF-8 without a byte-order mark.`);
    }
    if (/[\uD800-\uDFFF]/u.test(text)) {
      throw new Error(`${label} source contains invalid Unicode.`);
    }
    if (text.length > sourceLimit || encoder.encode(text).length > sourceLimit) {
      throw new Error(`${label} source must be at most ${sourceLimit} bytes in UTF-8.`);
    }
    if (!text.trim()) {
      throw new Error(`${label} source is empty.`);
    }
    return text;
  }

  function create(onEdit) {
    const byId = id => document.getElementById(id);
    const queueEditor = byId("queue-editor");
    const codeEditor = byId("code-editor");
    const message = byId("source-message");
    const fields = [
      { element: byId("arrivals"), label: "Arrivals", defaultValue: "4" },
      { element: byId("capacity"), label: "Original capacity", defaultValue: "3" },
      { element: byId("revised-capacity"), label: "Revised capacity", defaultValue: "5" },
    ];
    const left = {
      id: "left", area: byId("left-source"), picker: byId("left-file"),
      label: "Original", rule: "original", custom: false,
    };
    const right = {
      id: "right", area: byId("right-source"), picker: byId("right-file"),
      label: "Revised", rule: "revision", custom: false,
    };
    const sides = [left, right];
    let mode = "queue";

    function say(text) {
      message.textContent = text;
    }

    function queueValues() {
      return fields.map(({ element, label }) => {
        const value = element.value;
        if (!/^\d+$/.test(value) || Number(value) > 9999) {
          throw new Error(`${label} must be a whole number from 0 to 9999.`);
        }
        return Number(value);
      });
    }

    function setText(side, text, custom) {
      side.text = text;
      side.custom = custom;
      // Textareas normalize line endings. Keep the original text until an edit.
      side.area.value = text;
    }

    function refreshTemplates() {
      let values;
      try {
        values = queueValues();
      } catch (error) {
        return error.message;
      }
      const [arrivals, capacity, revised] = values;
      if (!left.custom) setText(left, queueRule(arrivals, capacity), false);
      if (!right.custom) setText(right, queueRule(arrivals, revised), false);
      return "";
    }

    function readCode(side) {
      if (side.pending) throw new Error(`${side.label} source file is still being read.`);
      if (side.replacement) throw new Error(`${side.label} source replacement needs a decision.`);
      if (side.error) throw new Error(side.error);
      return validateText(side.text, side.label);
    }

    function read() {
      if (mode === "queue") {
        const [arrivals, capacity, revised] = queueValues();
        return { left: queueRule(arrivals, capacity), right: queueRule(arrivals, revised), preset: true };
      }
      return { left: readCode(left), right: readCode(right), preset: false };
    }

    function switchMode(next) {
      if (mode === next) {
        onEdit();
        return;
      }
      mode = next;
      for (const side of sides) {
        side.pending = null;
        clearReplacement(side);
      }
      queueEditor.hidden = mode !== "queue";
      codeEditor.hidden = mode !== "code";
      const queueError = refreshTemplates();
      if (mode === "code") {
        say(left.error || right.error || (queueError && `${queueError} Unedited code uses the last valid queue template.`));
        left.area.focus();
      } else {
        say(queueError);
        fields[0].element.focus();
      }
      onEdit();
    }

    const useCode = () => switchMode("code");
    const useQueue = () => switchMode("queue");

    function clearReplacement(side) {
      side.replacement?.prompt.remove();
      side.replacement = null;
    }

    function offerSource(side, text, description, completed) {
      if (!side.custom || side.text === "") {
        setText(side, text, true);
        say(completed);
        return;
      }

      const prompt = document.createElement("div");
      prompt.className = "replace-prompt";
      const detail = document.createElement("p");
      detail.textContent = `${description} Your edited ${side.rule} has not changed.`;
      const candidate = { text, prompt };

      function button(id, label, replace) {
        const control = document.createElement("button");
        control.id = id;
        control.type = "button";
        control.className = "inline";
        control.textContent = label;
        control.addEventListener("click", () => {
          if (side.replacement !== candidate) return;
          clearReplacement(side);
          if (replace) setText(side, candidate.text, true);
          say(replace ? completed : `${side.label} draft kept.`);
          side.area.focus();
          onEdit();
        });
        return control;
      }

      prompt.append(detail, button(`${side.id}-replace`, `Replace edited ${side.rule}`, true),
        button(`${side.id}-keep-draft`, "Keep my draft", false));
      side.replacement = candidate;
      side.picker.after(prompt);
      say(`Decide whether to replace the edited ${side.rule} before proceeding.`);
    }

    async function loadFile(side) {
      const file = side.picker.files[0];
      if (!file) return;
      side.picker.value = "";
      for (const editor of sides) clearReplacement(editor);
      // A new selection invalidates any earlier read on this side.
      side.pending = null;
      side.error = "";
      if (file.size > sourceLimit) {
        side.error = `${side.label} source file must be at most ${sourceLimit} bytes.`;
        say(side.error);
        onEdit();
        return;
      }
      const request = Symbol();
      side.pending = request;
      say(`Reading ${side.label.toLowerCase()} source...`);
      onEdit();
      let bytes;
      let text;
      let problem = "";
      try {
        bytes = await file.arrayBuffer();
      } catch {
        problem = `Could not read the ${side.label.toLowerCase()} source file.`;
      }
      if (side.pending !== request) return;
      if (!problem) {
        try {
          text = decoder.decode(bytes);
        } catch {
          problem = `${side.label} source file is not valid UTF-8.`;
        }
      }
      if (!problem) {
        try {
          validateText(text, side.label);
        } catch (error) {
          problem = error.message;
        }
      }
      side.pending = null;
      side.error = problem;
      if (problem) {
        say(`${problem} The editor was not changed.`);
      } else {
        offerSource(side, text, "The selected file is ready to load.", `${side.label} source loaded.`);
      }
      onEdit();
    }

    function copyLeft() {
      let text;
      try {
        text = readCode(left);
      } catch (error) {
        say(error.message);
        onEdit();
        return;
      }
      clearReplacement(right);
      right.pending = null;
      right.error = "";
      offerSource(right, text, "The original source is ready to copy.", "Original source copied to the revised editor.");
      onEdit();
    }

    queueEditor.hidden = false;
    codeEditor.hidden = true;
    setText(left, queueRule(4, 3), false);
    setText(right, queueRule(4, 5), false);
    for (const { element, defaultValue } of fields) {
      if (!element.value) element.value = defaultValue;
      element.addEventListener("input", () => {
        for (const editor of sides) clearReplacement(editor);
        say(refreshTemplates());
        onEdit();
      });
    }
    refreshTemplates();
    for (const side of sides) {
      side.area.addEventListener("input", () => {
        for (const editor of sides) clearReplacement(editor);
        side.pending = null;
        side.error = "";
        side.text = side.area.value;
        side.custom = true;
        say("");
        onEdit();
      });
      side.picker.addEventListener("change", () => loadFile(side));
    }
    byId("copy-left").addEventListener("click", copyLeft);
    byId("use-code").addEventListener("click", useCode);
    byId("use-queue").addEventListener("click", useQueue);

    return { read, useQueue, useCode };
  }

  window.OriginSources = { create };
})();
