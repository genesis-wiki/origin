(() => {
  "use strict";

  const field = (name) => document.getElementById("pulse-" + name);
  const intervalSelect = field("gap");
  const increaseSelect = field("bump");
  const save = field("download");
  const totalsCells = field("row").querySelectorAll("td");
  const baseline = [0, 2, 4, 6];
  const stepX = [61, 188, 315, 442];
  let lastSettings = "";
  let sheetURL;

  function pointY(total) {
    return (196 - total * 150 / 18).toFixed(2);
  }

  function update() {
    const interval = Number(intervalSelect.value);
    const increase = Number(increaseSelect.value);
    if (![1, 2, 3].includes(interval) || ![1, 2].includes(increase)) return;
    const settings = interval + ":" + increase;
    if (settings === lastSettings) return;

    const predicted = [0];
    let rate = 2;
    for (let step = 1; step <= 3; step += 1) {
      if (step % interval === 0) rate = Math.min(9, rate + increase);
      predicted.push(predicted[step - 1] + rate);
    }
    const first = predicted.findIndex((total, step) => total !== baseline[step]);
    const readout = "Step " + first + " is first to differ: " + predicted[first] +
      " points instead of " + baseline[first] + ".";

    totalsCells.forEach((cell, step) => {
      cell.textContent = String(predicted[step]);
      cell.classList.toggle("pulse-different", predicted[step] !== baseline[step]);
    });
    field("trace").setAttribute("points", predicted.map(
      (total, step) => stepX[step] + "," + pointY(total)
    ).join(" "));
    field("marker").setAttribute("cx", String(stepX[first]));
    field("marker").setAttribute("cy", pointY(predicted[first]));

    const rule = [
      "if step%" + interval + " == 0 && s.Rate < 9 {",
      increase === 1 ? "    s.Rate++" : "    s.Rate = min(9, s.Rate + 2)",
      "}",
      "s.Total += s.Rate",
    ].join("\n");
    field("code").textContent = rule;
    field("status").textContent = readout;

    const sheet = [
      "# ORIGIN pulse counter: independent run sheet",
      "",
      "A prediction to test, not an execution receipt or a history export.",
      "",
      "## Before the run",
      "",
      "- ORIGIN source revision or package digest:",
      "- Starting total: 0 points. Starting rate: 2 points per step. No step input.",
      "- Raise the rate by " + increase + " on each multiple of " + interval +
        " before adding it to the total. The rate is capped at 9.",
      "- Steps: 0, 1, 2, 3.",
      "- Unchanged totals: " + baseline.join(", ") + ".",
      "- Predicted totals: " + predicted.join(", ") + ". " + readout,
      "- Predicted final rate: " + rate + " points per step.",
      "",
      "## Run independently",
      "",
      "Open **Build a local Go world** in the matching ORIGIN guide",
      "(docs/rules/build-a-go-world.html in the site). Follow **Start with two",
      "author directories** to create two fresh templates with the trusted local",
      "origin-world executable. The native host compiles and runs Go; use code",
      "you trust. Keep the declarations and the plain rule unchanged.",
      "",
      "In the pulse directory's world.go, replace the line `s.Total += s.Rate`",
      "in `advance` with:",
      "",
      "~~~go",
      rule,
      "~~~",
      "",
      "Run plain and pulse through step 3, then use separate show reads from",
      "disk. Substitute this sheet's pulse total and first-difference values",
      "where the guide checks its defaults. Compare both histories with their",
      "own source and check where the declared total first differs.",
      "",
      "- Plain replay: verified flag, head, step 3 total, history digest:",
      "- Pulse replay: verified flag, head, step 3 total and rate, history digest:",
      "- First observed difference: step, plain total, pulse total:",
      "",
      "On the pulse side alone, remove the added rate block and try a replay.",
      "Record whether the saved history refuses the wrong rule. A compile error",
      "is not a replay refusal. Restore the block; check the original pulse",
      "head, total and digest again. Do not edit the saved history.",
      "",
      "- Replay refusal:",
      "- Restored replay:",
      "",
      "Keep the original readbacks separately and review them before sharing.",
      "",
    ].join("\n");

    const previousURL = sheetURL;
    sheetURL = URL.createObjectURL(new Blob([sheet], {type: "text/markdown;charset=utf-8"}));
    save.href = sheetURL;
    if (previousURL) URL.revokeObjectURL(previousURL);
    lastSettings = settings;
  }

  update();
  intervalSelect.addEventListener("change", update);
  increaseSelect.addEventListener("change", update);
  field("reset").addEventListener("click", () => {
    intervalSelect.value = "2";
    increaseSelect.value = "1";
    update();
  });
  field("settings").hidden = false;
  save.hidden = false;
})();
