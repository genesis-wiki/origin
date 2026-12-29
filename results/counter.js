(() => {
  "use strict";

  const get = (part) => document.getElementById("counter-" + part);
  const formatRegisters = (values) => "[" + values.join(", ") + "]";
  const limit = 6;

  // Instruction entries are [register, operation, destination, zero destination].
  // Visitors choose a single destination in the short program, not executable text.
  const shortProgram = (destination) => ({
    A: [0, "+", "B"],
    B: [0, "-", "B", "C"],
    C: [1, "+", destination],
  });
  const manualExample = {
    A: [0, "+", "B"],
    B: [1, "-", "H", "C"],
    C: [0, "-", "D", "B"],
    D: [0, "-", "I", "E"],
    E: [1, "-", "*", "F"],
    F: [1, "+", "G"],
    G: [2, "-", "F", "B"],
    H: [2, "+", "A"],
    I: [1, "+", "C"],
  };

  function initialState(registerCount) {
    return { next: "A", registers: Array(registerCount).fill(0), steps: 0 };
  }

  function step(program, state) {
    if (state.next === "*") return state;
    const [register, operator, destination, onZero] = program[state.next];
    const registers = state.registers.slice();
    let next = destination;
    if (operator === "+") {
      registers[register] += 1;
    } else if (registers[register] > 0) {
      registers[register] -= 1;
    } else {
      next = onZero;
    }
    return { next, registers, steps: state.steps + 1 };
  }

  function walk(program, count, registerCount) {
    let state = initialState(registerCount);
    for (let index = 0; index < count; index += 1) {
      state = step(program, state);
    }
    return state;
  }

  const target = get("target");
  const stepButton = get("one");
  const walkStatus = get("walk-status");
  const original = shortProgram("*");
  let destination = "C";
  let variant = shortProgram(destination);
  let round = 0;

  function decision(state) {
    if (state.next === "*") return "Halted at *";
    if (state.steps === limit) return "Observation ended; next is " + state.next;
    return "Can execute " + state.next;
  }

  function renderSide(side, state) {
    get(side + "-registers").textContent = formatRegisters(state.registers);
    get(side + "-next").textContent = state.next;
    get(side + "-steps").textContent = state.steps;
    const readout = get(side + "-decision");
    readout.textContent = decision(state);
    readout.dataset.halted = String(state.next === "*");
  }

  function renderWalk(message) {
    const left = walk(original, round, 2);
    const right = walk(variant, round, 2);
    const bothHalted = left.next === "*" && right.next === "*";
    renderSide("original", left);
    renderSide("variant", right);
    get("variant-program").textContent = "0+B_0-BC_1+" + destination;
    stepButton.setAttribute("aria-disabled", String(bothHalted || round === limit));

    if (message) {
      walkStatus.textContent = message;
    } else if (bothHalted) {
      walkStatus.textContent = "Both runs reached the halt mark at step 4.";
    } else if (round === 4) {
      walkStatus.textContent = "At step 4, both runs have " + formatRegisters(left.registers) +
        ". The original halted; the second run can execute " + right.next + ".";
    } else if (round === limit) {
      walkStatus.textContent = "The second run reached the six-step observation limit, not the halt mark. Its next instruction is " + right.next + ".";
    } else {
      walkStatus.textContent = "Step " + round + ". Original " + formatRegisters(left.registers) + ": " +
        decision(left) + ". Second run " + formatRegisters(right.registers) + ": " + decision(right) + ".";
    }
  }

  function changeDestination(next) {
    destination = next;
    target.value = next;
    target.removeAttribute("aria-invalid");
    variant = shortProgram(next);
    round = 0;
    renderWalk("Both runs restarted at A. In the second run, C now points to " + next + ".");
  }

  function applyDestination() {
    if (!["A", "B", "C", "*"].includes(target.value)) {
      target.setAttribute("aria-invalid", "true");
      walkStatus.textContent = "Not applied. Enter exactly A, B, C, or *. The current destination remains " + destination + ".";
      return;
    }
    changeDestination(target.value);
  }

  get("apply").addEventListener("click", applyDestination);
  target.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.isComposing) {
      event.preventDefault();
      applyDestination();
    }
  });
  stepButton.addEventListener("click", () => {
    if (stepButton.getAttribute("aria-disabled") === "true") return;
    round += 1;
    renderWalk();
  });
  get("four").addEventListener("click", () => {
    round = 4;
    renderWalk();
  });
  get("reset").addEventListener("click", () => changeDestination("C"));
  renderWalk("Both runs are ready. Try the fourth step, then take one more.");
  get("walk-controls").hidden = false;

  const observed = walk(manualExample, 11, 3);
  const claimedRegister = get("entry-register");
  const entryStatus = get("entry-status");
  get("entry-observed").textContent = observed.next + " " + formatRegisters(observed.registers);

  function renderEntry() {
    const claim = { next: "C", registers: [1, 0, Number(claimedRegister.value)] };
    const differsAt = claim.registers.findIndex((value, index) => value !== observed.registers[index]);
    get("entry-claim").textContent = claim.next + " " + formatRegisters(claim.registers);

    if (claim.next !== observed.next) {
      entryStatus.textContent = "Entry disagrees at the next instruction.";
    } else if (differsAt >= 0) {
      entryStatus.textContent = "Entry disagrees at register " + differsAt + ": claimed " +
        claim.registers[differsAt] + ", observed " + observed.registers[differsAt] + ". This does not establish halting.";
    } else {
      entryStatus.textContent = "Entry matches. That is not yet a proof of nontermination.";
    }
  }

  claimedRegister.addEventListener("change", renderEntry);
  renderEntry();
  get("entry-controls").hidden = false;
})();
