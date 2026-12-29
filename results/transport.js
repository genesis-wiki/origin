(() => {
  "use strict";

  const transportControls = document.getElementById("transport-controls");
  const transportSlider = document.getElementById("transport-slider");
  const transportPrev = document.getElementById("transport-prev");
  const transportNext = document.getElementById("transport-next");
  const transportStep = document.getElementById("transport-step");
  const transportAnnouncement = document.getElementById("transport-announcement");
  const transportWhole = [...document.querySelectorAll("[data-transport-whole]")];
  const transportCarry = [...document.querySelectorAll("[data-transport-carry]")];
  const transportTotals = [...document.querySelectorAll("[data-transport-total]")];
  const transportMarks = [...document.querySelectorAll("[data-transport-marks]")];

  const transportDryKg = 32;
  const transportVaporKg = 24;
  const transportFinalStep = 32;

  function transportSettle(steps, keepCarry) {
    let whole = [transportVaporKg, 0];
    let carry = [0, 0];
    for (let step = 0; step < steps; step += 1) {
      // Each donor sends 1 of its 32 dry kilograms in the only active payment.
      // Store the pending fractions as integer counts of thirty-seconds.
      const owed = whole.map((kg, cell) => kg + carry[cell]);
      const sent = owed.map((amount) => Math.floor(amount / transportDryKg));
      carry = owed.map((amount) => keepCarry ? amount % transportDryKg : 0);
      // Both payments use the opening stocks; credit receipts together.
      whole = [whole[0] - sent[0] + sent[1], whole[1] - sent[1] + sent[0]];
    }
    return { whole, carry };
  }

  const transportDots = transportMarks.map((grid) => {
    const dots = Array.from({ length: transportVaporKg }, () => {
      const dot = document.createElement("span");
      dot.className = "transport-dot";
      return dot;
    });
    grid.append(...dots);
    grid.hidden = false;
    return dots;
  });

  function transportRender(requestedStep, announce = false) {
    const step = Math.min(transportFinalStep, Math.max(0, Math.round(requestedStep)));
    const live = transportSettle(step, true);
    const reopened = transportSettle(step, false);
    const stocks = [...live.whole, ...reopened.whole];
    const reading = "Step " + step + " of " + transportFinalStep
      + ". With carry, cell A " + stocks[0] + ", cell B " + stocks[1]
      + " kilograms. Without carry, cell A " + stocks[2] + ", cell B "
      + stocks[3] + " kilograms.";

    transportSlider.value = String(step);
    transportSlider.setAttribute("aria-valuetext", reading);
    transportStep.textContent = String(step);
    transportPrev.setAttribute("aria-disabled", String(step === 0));
    transportNext.setAttribute("aria-disabled", String(step === transportFinalStep));
    transportWhole.forEach((label, cell) => {
      label.textContent = String(stocks[cell]);
      transportDots[cell].forEach((dot, index) => {
        dot.classList.toggle("transport-dot-full", index < stocks[cell]);
      });
    });
    transportCarry.forEach((label, cell) => {
      label.textContent = live.carry[cell] === 0 ? "0" : live.carry[cell] + "/" + transportDryKg;
    });
    [live.whole, reopened.whole].forEach(([cellA, cellB], ledger) => {
      transportTotals[ledger].textContent = (cellA + cellB) + " kg";
    });
    if (announce) {
      transportAnnouncement.textContent = reading;
    }
  }

  transportSlider.addEventListener("input", () => transportRender(transportSlider.valueAsNumber));
  transportPrev.addEventListener("click", () => {
    if (transportSlider.valueAsNumber > 0) {
      transportRender(transportSlider.valueAsNumber - 1, true);
    }
  });
  transportNext.addEventListener("click", () => {
    if (transportSlider.valueAsNumber < transportFinalStep) {
      transportRender(transportSlider.valueAsNumber + 1, true);
    }
  });
  document.querySelectorAll("[data-transport-jump]").forEach((button) => {
    button.addEventListener("click", () => transportRender(Number(button.dataset.transportJump), true));
  });

  transportRender(transportFinalStep);
  document.getElementById("transport-dot-key").hidden = false;
  transportControls.hidden = false;
})();
