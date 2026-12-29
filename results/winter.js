(() => {
  "use strict";

  const controls = document.getElementById("winter-switch");
  const available = document.getElementById("winter-with");
  const withheld = document.getElementById("winter-without");
  const status = document.getElementById("winter-status");
  if (!controls || !available || !withheld || !status) return;

  const outcomes = {
    both: "Both branches shown.",
    with: "Aid available: resident 4 is alive at the end of day 7.",
    without: "Aid withheld: resident 4 died of dehydration on day 7."
  };

  function show(view, announce) {
    available.hidden = view === "without";
    withheld.hidden = view === "with";
    if (announce) status.textContent = outcomes[view];
  }

  controls.addEventListener("change", (event) => {
    const choice = event.target;
    if (choice.name === "winter-view" && choice.checked && Object.hasOwn(outcomes, choice.value)) {
      show(choice.value, true);
    }
  });

  const selected = controls.querySelector('input[name="winter-view"]:checked');
  show(selected?.value ?? "both", false);
  controls.hidden = false;
})();
