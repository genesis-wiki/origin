(() => {
  "use strict";

  const excerptBytes = 5171;
  const excerptHash = "08a9632cb21d6945e1f7306faa63cd8c4aa30e4a7ca6dcb6e70a4f321d8c2e88";
  const expectedObservation = { effort: 2, reading: -1, reserve: 1 };
  const message = document.getElementById("verification-result");
  const input = document.getElementById("evidence-file");
  const chooser = document.getElementById("choose-evidence");
  const panel = document.getElementById("local-check");
  const cryptoFallback = document.getElementById("crypto-fallback");

  if (!globalThis.crypto?.subtle || typeof TextDecoder !== "function" || typeof TextEncoder !== "function") {
    cryptoFallback.hidden = false;
    return;
  }

  const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);
  const isHash = (value) => typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);

  function check(condition, description) {
    if (!condition) throw new Error(description);
  }

  async function sha256(bytes) {
    const digest = new Uint8Array(await globalThis.crypto.subtle.digest("SHA-256", bytes));
    return Array.from(digest, (part) => part.toString(16).padStart(2, "0")).join("");
  }

  async function verify(file) {
    check(file.size === excerptBytes, "The file size differs from the recorded excerpt. Select the original download.");
    const bytes = await file.arrayBuffer();
    check(await sha256(bytes) === excerptHash, "The SHA-256 does not match. The file is not the exact recorded excerpt.");

    const record = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    check(record.format === "origin.catchment.comparison.v1", "Unrecognized excerpt format.");
    const { original, branch } = record.comparison;
    check(original.length === 7 && branch.length === 7 && same(original.slice(0, 6), branch.slice(0, 6)),
      "The histories do not match through step 6.");
    const firstActions = ["inspect", "rest", "rest", "clear", "collect", "rest"];
    check(firstActions.every((action, index) =>
      original[index].step === index + 1 && original[index].action === action && original[index].outcome === "granted"),
      "The first six actions or verdicts do not match the record.");

    const observationHash = "sha256:" + await sha256(new TextEncoder().encode(JSON.stringify(expectedObservation)));
    for (const side of ["original", "branch"]) {
      const { observation, observation_sha256: storedHash } = record.step_7_inputs[side];
      check(same(observation, expectedObservation) && storedHash === observationHash,
        "The step 7 observations or their hashes do not match.");
    }

    const denied = original[6];
    const granted = branch[6];
    check(denied.step === 7 && denied.action === "collect" && denied.outcome === "denied" &&
      denied.reason === "precondition-unsatisfied" && same(denied.public_after, { reserve: 0, effort: 2, reading: -1 }) &&
      granted.step === 7 && granted.action === "rest" && granted.outcome === "granted" &&
      same(granted.public_after, { reserve: 0, effort: 4, reading: -1 }),
      "The step 7 actions, verdicts or resulting public states do not match.");

    const { original: originalRain, recipient: recipientRain } = record.rain_input_by_step;
    check(originalRain.length === 16 && same(originalRain, recipientRain) &&
      original.every((row, index) => row.rain_input === originalRain[index]) &&
      branch.every((row, index) => row.rain_input === recipientRain[index]),
      "The two rain sequences do not agree.");

    const cuts = record.checkpoints;
    for (const [key, step, records] of [
      ["original_end", 16, 65], ["source_branch", 7, 33], ["exported_parent", 0, 1],
      ["exported_branch", 7, 33], ["recipient_prefix", 7, 33], ["recipient_end", 16, 69],
    ]) {
      const cut = cuts[key];
      check(cut.step === step && cut.records === records && isHash(cut.prefix_sha256),
        "A recorded checkpoint is missing or does not match.");
    }
    check(same(cuts.source_branch, cuts.exported_branch) && same(cuts.exported_branch, cuts.recipient_prefix),
      "The export and recipient prefix digests do not agree.");
  }

  let selection = 0;
  panel.hidden = false;
  chooser.addEventListener("click", () => {
    input.value = "";
    input.click();
  });
  input.addEventListener("change", async () => {
    const current = ++selection;
    const file = input.files[0];
    delete message.dataset.result;
    message.textContent = file ? "Checking the selected file..." : "";
    if (!file) return;
    try {
      await verify(file);
      if (current !== selection) return;
      message.dataset.result = "pass";
      message.textContent = "PASS: exact file. Steps 1-6 match. At step 7 both saw reserve 1, effort 2, reading -1; " +
        "the original records collect / denied and the branch rest / granted. All 16 rain inputs and the three handoff prefix digests match.";
    } catch (error) {
      if (current !== selection) return;
      message.dataset.result = "fail";
      const expectedError = error instanceof Error && /^The |^A recorded |^Unrecognized /.test(error.message);
      const details = expectedError ? error.message : "The browser could not complete the check. Try the Python check below.";
      message.textContent = "Check failed: " + details;
    }
  });
})();
