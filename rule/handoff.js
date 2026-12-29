(() => {
  "use strict";

  const byId = id => document.getElementById(id);
  const experiment = byId("experiment");
  if (experiment.hidden) return;

  const choices = new URLSearchParams(window.location.search).getAll("ship");
  if (!choices.length) {
    if (window.location.hash === "#code") byId("use-code").click();
    return;
  }

  const context = byId("rule-handoff");
  const message = byId("handoff-message");
  context.hidden = false;
  const [choice] = choices;
  if (choices.length !== 1 || !choice || choice.length > 4 || /[^0-9]/.test(choice)) {
    message.textContent = "The link did not provide one valid revised capacity. Enter a whole number from 0 to 9999, then run both rules.";
    return;
  }

  const capacity = byId("revised-capacity");
  capacity.value = String(Number(choice));
  // Run the same input-change path as a manual edit, including the source templates.
  capacity.dispatchEvent(new Event("input", { bubbles: true }));

  const units = capacity.value === "1" ? "order" : "orders";
  const label = `Revised capacity: ${capacity.value} ${units} per shift`;
  message.textContent = `${label}. Using the value from the link.`;
  const readout = byId("handoff-result");
  readout.textContent = label;
  readout.hidden = false;
  const editChoice = byId("edit-choice");
  const editInputs = byId("edit-inputs");
  editChoice.hidden = false;
  editInputs.hidden = true;

  // Keep the real runner status beside the linked value during the initial run.
  const status = byId("run-status");
  context.append(status);
  function resumeEditing() {
    context.hidden = true;
    readout.hidden = true;
    editChoice.hidden = true;
    editInputs.hidden = false;
    byId("run-controls").after(status);
    experiment.removeEventListener("input", resumeEditing);
    byId("use-code").removeEventListener("click", resumeEditing);
  }
  experiment.addEventListener("input", resumeEditing);
  byId("use-code").addEventListener("click", resumeEditing);
  byId("run").click();
})();
