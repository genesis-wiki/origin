(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const runner = window.OriginPreview;
  if (!runner?.start || !window.OriginSources || !window.OriginReadout ||
      !window.OriginQueueChart || !window.ResizeObserver || !window.OriginArchive || !window.Worker || !window.WebAssembly) return;

  const run = byId("run");
  const stop = byId("cancel");
  const outcome = byId("outcome");
  const readout = byId("readout");
  const status = byId("run-status");
  const saveStatus = byId("save-status");
  let active = null;
  let saved = null;

  function reset() {
    const previous = active;
    window.OriginQueueChart.clear();
    active = null;
    saved = null;
    outcome.hidden = true;
    byId("native").open = false;
    readout.replaceChildren();
    byId("commands").textContent = "";
    byId("native-status").textContent = "";
    saveStatus.textContent = "";
    status.textContent = "";
    stop.hidden = true;
    run.hidden = false;
    if (previous) previous.cancel();
  }
  function invalidate() {
    const changed = Boolean(saved || active);
    reset();
    if (changed) status.textContent = "The inputs changed. Run again to compare these versions.";
  }
  const rules = window.OriginSources.create(invalidate);
  for (const field of ["cut", "steps"]) {
    byId(field).addEventListener("input", invalidate);
  }
  function integer(id, min, name) {
    const value = byId(id).valueAsNumber;
    if (!Number.isInteger(value) || value < min || value > 32) {
      throw new Error(name + " must be a whole number from " + min + " to 32.");
    }
    return value;
  }
  function inputs() {
    return {
      ...rules.read(),
      cut: integer("cut", 0, "Branch step"),
      steps: integer("steps", 1, "Additional steps")
    };
  }
  function same(a, b) {
    return ["left", "right", "cut", "steps", "preset"].every(key => a[key] === b[key]);
  }
  function receipt(snapshot, result) {
    const { cut, steps } = snapshot;
    const commands = [
      "origin-world --json fork-rules --trusted-original original.star --trusted-revision revision.star --at " +
        cut + " --steps " + steps + " --out pair",
      "origin-world --json verify-rules --trust-local-rules --at " + cut + " pair"
    ].join("\n");
    const reason = [result.left, result.right].some(branch => branch.status === "rejected")
      ? "A rule was rejected. Correct the error and run both versions again before creating a native history."
      : snapshot.left === snapshot.right
        ? "These files are identical. The native fork-rules command needs two different rule files. Change the revision and run both versions again."
        : "";
    const check = reason || "After a successful run, check report.cut.step and report.public_view.first_observed_difference. A gap is not a tie.";
    const next = reason ? "ORIGIN | Browser comparison only\n\n" + reason + "\n" : [
      "ORIGIN | Run these rules locally", "",
      "These are rule sources and browser observations, not a native history.",
      "Review both sources before running them. Use a matching origin-world",
      "that provides fork-rules and verify-rules. Start in this folder with",
      "no existing pair directory. The commands use the default tick action.", "",
      commands, "", check, "",
      "Do not treat a failed command or a partial output folder as a verified run.",
      "A matching replay checks the histories, not the author's identity.", ""
    ].join("\n");
    const report = JSON.stringify({
      format: "origin.browser.rule-comparison.v1",
      purpose: "Local public views only. Not a native history or verification receipt.",
      rules: { left: "original.star", right: "revision.star" },
      action: "tick",
      meaning: "View strings preserve the JSON reported by the rules. Only shared steps can differ. A null firstDifference does not rule out a gap or rejection.",
      comparison: result
    }, null, 2) + "\n";
    return { snapshot, commands: reason ? "" : commands, check, report, next };
  }

  run.addEventListener("click", async () => {
    if (active) return;
    reset();
    let job = null;
    try {
      const snapshot = inputs();
      const { left, right, cut, steps } = snapshot;
      job = runner.start({ left, right, cut, steps });
      active = job;
      run.hidden = true;
      stop.hidden = false;
      status.textContent = "Running both rules locally…";
      const result = await job.result;
      if (active !== job) return;
      if (!same(snapshot, inputs())) { invalidate(); return; }
      if (!result?.left || !result.right || result.cut !== cut || result.steps !== steps) {
        throw new Error("The local engine did not return this pair. No comparison was saved.");
      }
      window.OriginReadout.show(readout, result, snapshot.preset);
      byId("finding").textContent = result.firstDifference === null ? "Comparison" : "First difference";
      saved = receipt(snapshot, result);
      byId("commands").textContent = saved.commands;
      byId("commands").parentElement.hidden = !saved.commands;
      byId("native-intro").hidden = !saved.commands;
      byId("native").open = !saved.commands;
      byId("native-status").textContent = saved.check;
      status.textContent = "";
      outcome.hidden = false;
      outcome.focus({ preventScroll: true });
      outcome.scrollIntoView({ block: "start" });
    } catch (err) {
      if (active !== job) return;
      saved = null;
      outcome.hidden = true;
      status.textContent = "Could not run the comparison. " + (err?.message || "Check both rule files and try again.");
    } finally {
      if (active === job) {
        active = null;
        run.hidden = false;
        stop.hidden = true;
      }
    }
  });
  stop.addEventListener("click", () => {
    reset();
    status.textContent = "Run stopped. No comparison was saved.";
    run.focus();
  });
  function link(id, name, make) {
    byId(id).addEventListener("click", () => {
      try {
        if (!saved || !same(saved.snapshot, inputs())) { invalidate(); return; }
        const blob = make(saved);
        const anchor = document.createElement("a");
        const url = URL.createObjectURL(blob);
        anchor.href = url;
        anchor.download = name;
        document.body.append(anchor);
        try { anchor.click(); }
        finally {
          anchor.remove();
          setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
        saveStatus.textContent = "Download requested: " + name;
      } catch (err) {
        saveStatus.textContent = "Could not prepare the download. " + (err?.message || "Try saving the files separately.");
      }
    });
  }
  link("save-pair", "origin-rule-comparison.zip", r =>
    window.OriginArchive.make(r.snapshot.left, r.snapshot.right, r.report, r.next));
  link("save-original", "original.star", r => new Blob([r.snapshot.left], { type: "text/plain;charset=utf-8" }));
  link("save-revision", "revision.star", r => new Blob([r.snapshot.right], { type: "text/plain;charset=utf-8" }));
  link("save-report", "comparison.json", r => new Blob([r.report], { type: "application/json" }));
  window.addEventListener("pagehide", reset);
  byId("unavailable").hidden = true;
  byId("experiment").hidden = false;
})();
