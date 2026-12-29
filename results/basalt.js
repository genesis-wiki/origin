(function () {
  "use strict";

  const controls = document.getElementById("basalt-controls");
  const reset = document.getElementById("basalt-reset");
  const reading = document.getElementById("basalt-reading");
  const table = document.getElementById("basalt-witness");

  if (!controls || !reset || !reading || !table) {
    return;
  }

  const notes = new Map([
    ["start", "Both runs stay open after the second crossing is refused. The refusals here do not explain the different endings."],
    ["split", "This is the first different verdict: tier 4 is refused entry and reaches a cold terminal condition; tier 7 can enter."],
    ["exit", "Only tier 7 has a return at moment 6. Tier 4 does not have a later failed return; it has no later record."]
  ]);
  const options = Array.from(controls.querySelectorAll("input[type=radio]"));
  const rows = Array.from(table.querySelectorAll("tbody tr"));
  const split = options.find((option) => option.value === "split");

  if (!split) {
    return;
  }

  function focusCheckpoint(checkpoint) {
    const note = notes.get(checkpoint);

    if (!note) {
      return;
    }

    for (const row of rows) {
      row.classList.toggle("basalt-focused", row.dataset.basaltCheckpoint === checkpoint);
    }

    reading.textContent = note;
  }

  for (const option of options) {
    option.addEventListener("change", () => focusCheckpoint(option.value));
  }

  reset.addEventListener("click", () => {
    split.checked = true;
    focusCheckpoint(split.value);
    split.focus();
  });

  const entry = options.find((option) => option.checked) || split;
  entry.checked = true;
  focusCheckpoint(entry.value);
  controls.hidden = false;
  reading.hidden = false;
})();
