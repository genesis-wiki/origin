(() => {
  "use strict";

  const controls = document.getElementById("memory-controls");
  const slider = document.getElementById("memory-decision");
  const reading = document.getElementById("memory-reading");
  const table = document.getElementById("memory-data");
  const rows = Array.from(table.tBodies[0].rows);
  const deadline = Number(table.dataset.deadline);
  const target = Number(table.dataset.target);
  const jumps = controls.querySelectorAll("button");

  function renderReading() {
    const index = slider.valueAsNumber;
    const cells = rows[index].cells;
    const priority = Number(cells[1].textContent);
    const recency = Number(cells[2].textContent);
    const control = Number(cells[3].textContent);
    let interpretation = "The deadline has not arrived.";
    if (index === deadline) {
      interpretation = priority >= target
        ? "The responsive priority run meets the deadline; the other plotted runs miss it."
        : "The responsive priority run misses the deadline.";
    }

    rows.forEach((row) => row.removeAttribute("aria-current"));
    rows[index].setAttribute("aria-current", "true");
    slider.setAttribute("aria-valuetext", "Decision " + index + " of " + deadline);
    reading.textContent = "Decision " + index + ". Reserve units: priority " + priority
      + "; recency " + recency + "; each memory-ignored control " + control
      + ". " + interpretation;
  }

  slider.addEventListener("input", renderReading);
  jumps.forEach((button) => {
    button.addEventListener("click", () => {
      slider.value = button.value;
      renderReading();
    });
  });
  renderReading();
  controls.hidden = false;
})();
