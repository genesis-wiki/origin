(() => {
  "use strict";
  // All comparisons are exact. Decimal formatting and chart heights are display only.
  const methods = ["area", "equal-bands"];
  const invalid = (message) => { throw new Error(message); };
  function ratio(p, q = 1n) {
    if (q <= 0n) invalid("Invalid denominator.");
    let x = p < 0n ? -p : p, y = q;
    while (y) { const r = x % y; x = y; y = r; }
    return [p / x, q / x];
  }
  const plus = ([a, b], [c, d]) => ratio(a*d + c*b, b*d);
  const times = ([a, b], [c, d]) => ratio(a*c, b*d);
  const minus = (b, a) => plus(b, [-a[0], a[1]]);
  const exact = ([n, d]) => d === 1n ? String(n) : n + "/" + d;
  const fromString = (s) => ratio(...s.split("/").map(BigInt));
  const kelvin = ([n, d]) => {
    const units = (n * 2000n + d) / (2n*d);
    return units / 1000000n + "." + String(units % 1000000n).padStart(6, "0");
  };
  const fromCase = rows => rows.map(row => row.map(fromString));

  function score(bands, method) {
    if (bands.length !== 36 || !methods.includes(method)) invalid("Expected a rule and 36 bands.");
    let a = ratio(0n), b = ratio(0n), sum = ratio(0n);
    for (const [share, meanA, meanB] of bands) {
      const weight = method === "area" ? share : ratio(1n, 36n);
      sum = plus(sum, weight);
      a = plus(a, times(weight, meanA));
      b = plus(b, times(weight, meanB));
    }
    if (exact(sum) !== "1") invalid("The band area shares must sum to one.");
    const delta = minus(b, a);
    return {
      a_K: kelvin(a), b_K: kelvin(b),
      a_mae_mk_exact: exact(a), b_mae_mk_exact: exact(b),
      b_minus_a_mae_mk_exact: exact(delta),
      winner: delta[0] > 0n ? "a" : delta[0] < 0n ? "b" : "tie"
    };
  }
  const pair = bands => Object.fromEntries(methods.map(method => [method, score(bands, method)]));
  const change = scores => {
    const {winner: a} = scores.area, {winner: b} = scores["equal-bands"];
    return a === b ? "unchanged" : a === "tie" || b === "tie" ? "tie_changed" : "winner_reversed";
  };

  function toBands(rows) {
    if (!Array.isArray(rows) || rows.length !== 36) invalid("Expected 36 entries in evidence.bands.");
    let total = 0n;
    const cells = rows.map((record, i) => {
      const name = "evidence.bands[" + i + "]";
      if (!record || record.south_millideg !== i*5000 - 90000 || record.north_millideg !== i*5000 - 85000)
        invalid(name + ": incorrect 5-degree boundaries or band order.");
      function integer(field, max) {
        const text = record[field];
        if (typeof text !== "string" || !/^(0|[1-9][0-9]{0,28})$/.test(text) || BigInt(text) > max)
          invalid(name + "." + field + ": expected an in-range decimal string.");
        return BigInt(text);
      }
      const area = integer("area_m2", 9223372036854775807n);
      if (area === 0n) invalid(name + ".area_m2 must be positive.");
      total += area;
      return [area, ...["a", "b"].map(side =>
        ratio(integer(side + "_absolute_error_mk_m2", area * 2147483647n), area))];
    });
    return cells.map(([area,a,b]) => [ratio(area,total),a,b]);
  }

  function readJSON(text) {
    if (text.length > 131072) invalid("Paste just one report, up to 131,072 characters.");
    let result;
    try { result = JSON.parse(text); }
    catch { invalid("Paste a single JSON report, without the command or console messages."); }
    // Avoid treating a second occurrence of a field as a silent correction.
    const stack = [];
    const token = /"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g;
    for (const [part] of text.matchAll(token)) {
      if (part === "{" || part === "[") {
        if (stack.length > 16) invalid("Unexpected nesting in this report.");
        stack.push(new Set());
      } else if (part === "}" || part === "]") stack.pop();
      else if (part.endsWith(":")) {
        const key = JSON.parse(part.slice(0,-1));
        const keys = stack[stack.length-1];
        if (keys.has(key)) invalid("A JSON field appears twice in the same object.");
        keys.add(key);
      }
    }
    return result;
  }

  function check(text) {
    const data = readJSON(text);
    const scores = pair(toBands(data?.evidence?.bands));
    const both = Object.hasOwn(data, "alternative");
    const discrepancies = [];
    const inspect = (field, got, expected) => {
      if (got !== expected) discrepancies.push({field, expected});
    };
    for (const key of both ? ["original", "alternative"] : ["original"]) {
      const entry = data[key];
      if (!entry || !methods.includes(entry.weighting))
        invalid(key + ".weighting must be area or equal-bands.");
      const expected = scores[entry.weighting];
      inspect(key + ".step", entry.step, 2);
      for (const field of ["winner","b_minus_a_mae_mk_exact"])
        inspect(key + ".decision." + field, entry.decision?.[field], expected[field]);
    }
    if (both) {
      const other = methods.find(method => method !== data.original.weighting);
      inspect("alternative.weighting", data.alternative.weighting, other);
      inspect("fork_step", data.fork_step, 1);
      inspect("choice_change", data.choice_change, change(scores));
    } else if (Object.hasOwn(data, "choice_change") || Object.hasOwn(data, "fork_step")) {
      invalid("The report mentions a fork without an alternative decision.");
    }
    return {
      format: "origin.browser.weighting-arithmetic.v1",
      purpose: "Recalculation of the supplied 36 band summaries. Not a native replay or verification receipt.",
      limitations: "Only step numbers, weighting choices, exact B minus A margins, winners and the reported change are checked. No check of approximate fields, labels, CSVs, units, source, hashes or histories.",
      reported_rules: both ? [data.original.weighting,data.alternative.weighting] : [data.original.weighting],
      status: discrepancies.length ? "discrepancy" : "checked-fields-match",
      scores, recalculated_choice_change: change(scores), discrepancies
    };
  }

  function practice(example) {
    const bands = fromCase(example);
    const scores = pair(bands);
    const report = {
      practice: "Reduced practice claim. One wrong winner. Not a native receipt.",
      evidence: { bands: bands.map(([[p,q],a,b], i) => {
        const weight = p*342n/q;
        return {
          south_millideg: -90000+5000*i, north_millideg: -85000+5000*i,
          area_m2: String(weight),
          a_absolute_error_mk_m2: exact(times(a, ratio(weight))),
          b_absolute_error_mk_m2: exact(times(b, ratio(weight)))
        };
      }) }
    };
    report.fork_step = 1;
    report.choice_change = change(scores);
    for (const [key, rule] of [["original","area"], ["alternative","equal-bands"]]) {
      report[key] = { step:2, weighting:rule, decision: {
        b_minus_a_mae_mk_exact: scores[rule].b_minus_a_mae_mk_exact, winner: "a"
      }};
    }
    return JSON.stringify(report, null, 2);
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {score, pair, change, check, fromCase, practice};
    return;
  }
  if (typeof bandCases === "undefined") return;
  const field = id => document.getElementById(id);
  // A small positive error is not an exact match, even if it rounds to zero.
  function displayedError(score, side) {
    const rounded = score[side + "_K"];
    if (rounded !== "0.000000") return rounded;
    return score[side + "_mae_mk_exact"] === "0" ? "0" : "<0.000001";
  }
  const table = (id, scores) => {
    const body = field(id);
    body.replaceChildren();
    for (const method of methods) {
      const score = scores[method];
      const tr = document.createElement("tr");
      const label = document.createElement("th");
      label.scope = "row";
      label.textContent = method === "area" ? "By area" : "By band";
      tr.append(label);
      const values = id === "your-scores"
        ? [displayedError(score, "a"), displayedError(score, "b")]
        : [score.a_K + " K", score.b_K + " K"];
      for (const text of [...values, score.winner.toUpperCase()]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        tr.append(cell);
      }
      body.append(tr);
    }
  };

  const copyIds = ["case-kicker","case-heading","case-copy","case-explanation"];
  const copy = {
    january: copyIds.map(id => field(id).textContent),
    synthetic: ["Synthetic grid · 36 bands", "The winner flips.",
      "A misses by 60 mK near the South Pole. B misses by 40 mK near the equator. Everywhere else, both are exact.",
      "A’s error is bigger, but B’s covers 18 times the area. A wins by area. Give each band one vote and B wins. No input cell moved."]
  };
  function select(key, announce) {
    const bands = fromCase(bandCases[key]);
    const scores = pair(bands);
    copyIds.forEach((id,i) => field(id).textContent = copy[key][i]);
    table("case-table", scores);
    const delta = bands.map(([,a,b]) => {
      const [n,d] = minus(b,a);
      return Number(n)/Number(d);
    });
    const scale = Math.max(...delta.map(Math.abs)) || 1;
    const plot = field("bars");
    plot.replaceChildren();
    delta.forEach((value, i) => {
      const mark = document.createElementNS("http://www.w3.org/2000/svg","rect");
      const height = Math.max(1, Math.abs(value)*49/scale);
      mark.setAttribute("x", String(i*15 + 2));
      mark.setAttribute("y", String(value > 0 ? 52-height : 52));
      mark.setAttribute("width", "11");
      mark.setAttribute("height", String(height));
      mark.setAttribute("fill", value > 0 ? "#edc47b" : value < 0 ? "#d2e1ee" : "#716c60");
      plot.append(mark);
    });
    const countA = delta.filter(v => v>0).length;
    const countB = delta.filter(v => v<0).length;
    field("case-bands").textContent = "B minus A error by latitude band. A is closer in " +
      countA + ", B in " + countB + "; " + (36-countA-countB) + " tied. Scale: ±" +
      (scale/1000).toFixed(3) + " K.";
    field("band-plot").hidden = false;
    document.querySelectorAll("[data-case]").forEach(button => {
      button.setAttribute("aria-pressed", String(button.dataset.case === key));
    });
    if (announce) field("example-update").textContent = copy[key][1] + " " + field("case-table").innerText;
  }
  select("january", false);
  document.querySelectorAll("[data-case]").forEach(button => {
    button.addEventListener("click", () => select(button.dataset.case, true));
    button.hidden = false;
  });

  const input = field("score-input");
  const status = field("score-status");
  const result = field("score-result");
  const issues = field("score-issues");
  let current = null;
  let blobUrl;
  function revokeCheck() {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    blobUrl = null;
  }
  function reset() {
    revokeCheck();
    current = null;
    result.hidden = true;
    field("your-scores").replaceChildren();
    field("area-gap").textContent = field("band-gap").textContent = "";
    issues.replaceChildren();
    status.textContent = "";
  }
  function clear() { input.value = ""; reset(); }
  function recalculate() {
    reset();
    try { current = check(input.value); }
    catch (error) { status.textContent = error.message; return; }
    table("your-scores", current.scores);
    for (const rule of methods) {
      const gap = current.scores[rule].b_minus_a_mae_mk_exact;
      const sign = gap === "0" || gap.startsWith("-") ? "" : "+";
      field(rule === "area" ? "area-gap" : "band-gap").textContent = sign + gap + " mK";
    }
    for (const issue of current.discrepancies) {
      const li = document.createElement("li");
      li.textContent = issue.field + " — expected " + issue.expected + ".";
      issues.append(li);
    }
    const n = current.discrepancies.length;
    status.textContent = (n ? "Discrepancies: " + n + ". Check the fields below." :
      "The reported winners and exact margins match the band totals.") +
      (current.reported_rules.length === 1 ? " Only one rule was reported; the other score is calculated here." : "");
    result.hidden = false;
  }
  input.addEventListener("input", reset);
  field("score-submit").addEventListener("click", recalculate);
  field("score-clear").addEventListener("click", () => { clear(); input.focus(); });
  field("score-test").addEventListener("click", () => {
    if (input.value.trim()) {
      status.textContent = "Clear the editor first to try the example. Your current input has not changed.";
      return;
    }
    input.value = practice(bandCases.synthetic);
    recalculate();
    status.textContent = 'Practice: the last winner says "a". Why does the band rule favor B? Try changing that last "a" to "b" and recalculate.';
    input.scrollTop = input.scrollHeight;
  });
  field("save-scores").addEventListener("click", () => {
    if (!current) return;
    revokeCheck();
    const local = URL.createObjectURL(new Blob([JSON.stringify(current,null,2)+"\n"],{type:"application/json"}));
    blobUrl = local;
    const link = document.createElement("a");
    link.href = local;
    link.download = "temperature-score-check.json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => { if (blobUrl === local) revokeCheck(); }, 1500);
  });
  window.addEventListener("pagehide", clear);
  window.addEventListener("pageshow", event => { if (event.persisted) clear(); });
  function openRecipe() {
    if (location.hash === "#make-report") field("make-report").open = true;
  }
  window.addEventListener("hashchange", openRecipe);
  openRecipe();
  field("score-tool").hidden = false;
})();
