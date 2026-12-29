(() => {
  "use strict";

  if (typeof bandCases === "undefined" || bandCases.january.length !== 36) return;

  const svgNamespace = "http://www.w3.org/2000/svg";
  const fixedWeight = 1 / 36;
  const element = id => document.getElementById("temperature-" + id);

  function fraction(text) {
    const [numerator, denominator = "1"] = text.split("/");
    return Number(numerator) / Number(denominator);
  }

  function bandName(index) {
    const south = index * 5 - 90;
    const north = south + 5;
    if (north === 0) return "5° S–0°";
    if (south === 0) return "0°–5° N";
    if (north < 0) return Math.abs(north) + "–" + Math.abs(south) + "° S";
    return south + "–" + north + "° N";
  }

  function signed(value) {
    const sign = value < 0 ? "−" : value > 0 ? "+" : "";
    return sign + Math.abs(value).toFixed(3) + " mK";
  }

  function rankText(rank) {
    if (rank >= 11 && rank <= 13) return rank + "th of 36";
    const endings = {1: "st", 2: "nd", 3: "rd"};
    return rank + (endings[rank % 10] || "th") + " of 36";
  }

  const bands = bandCases.january.map(([exactWeight, exactA, exactB], index) => {
    const areaWeight = fraction(exactWeight);
    const errorA = fraction(exactA);
    const errorB = fraction(exactB);
    const gap = errorB - errorA;
    return {
      label: bandName(index), exactWeight, exactA, exactB, areaWeight, errorA, errorB, gap,
      areaImpact: gap * areaWeight,
      bandImpact: gap * fixedWeight
    };
  });

  function buildStrip(svg, weightFor) {
    const stripWidth = 360;
    let boundary = 0;
    const tiles = bands.map(band => {
      const tile = document.createElementNS(svgNamespace, "rect");
      const width = stripWidth * weightFor(band);
      const midpoint = boundary + width / 2;
      tile.setAttribute("class", "temperature-tile");
      tile.setAttribute("x", String(boundary));
      tile.setAttribute("y", "5");
      tile.setAttribute("width", String(width));
      tile.setAttribute("height", "10");
      svg.append(tile);
      boundary += width;
      return {tile, midpoint};
    });
    const pointer = document.createElementNS(svgNamespace, "line");
    pointer.setAttribute("class", "temperature-strip-pointer");
    pointer.setAttribute("y1", "1");
    pointer.setAttribute("y2", "19");
    svg.append(pointer);
    return {tiles, pointer};
  }

  function highlight(strip, index) {
    if (strip.current) strip.current.classList.remove("temperature-current");
    const {tile, midpoint} = strip.tiles[index];
    const coordinate = String(midpoint);
    tile.classList.add("temperature-current");
    strip.current = tile;
    strip.pointer.setAttribute("x1", coordinate);
    strip.pointer.setAttribute("x2", coordinate);
  }

  const selector = element("band");
  const previous = element("previous");
  const next = element("next");
  const areaStrip = buildStrip(element("area-strip"), band => band.areaWeight);
  const equalStrip = buildStrip(element("band-strip"), () => fixedWeight);

  function renderImpact(rule, weight, value) {
    element(rule + "-weight").textContent = (weight * 100).toFixed(3) + "%";
    element(rule + "-impact").textContent = signed(value);
    const key = rule + "Impact";
    const rank = 1 + bands.filter(band => Math.abs(band[key]) > Math.abs(value)).length;
    element(rule + "-rank").textContent = rankText(rank);
  }

  function selectBand(position, announce) {
    const index = position - 1;
    const band = bands[index];
    selector.value = String(position);
    selector.setAttribute("aria-valuetext", band.label + ", band " + position + " of 36");
    previous.setAttribute("aria-disabled", String(position === 1));
    next.setAttribute("aria-disabled", String(position === bands.length));
    highlight(areaStrip, index);
    highlight(equalStrip, index);

    element("reading-title").textContent = band.label;
    element("error-a").textContent = (band.errorA / 1000).toFixed(6) + " K";
    element("error-b").textContent = (band.errorB / 1000).toFixed(6) + " K";
    const closer = band.gap > 0 ? "Jan. 2020" : "Jan. 2021";
    const gapText = band.gap === 0 ? "The two Januaries are tied here."
      : closer + " is closer here by " + Math.abs(band.gap).toFixed(3) + " mK.";
    element("band-gap").textContent = gapText;
    renderImpact("area", band.areaWeight, band.areaImpact);
    renderImpact("band", fixedWeight, band.bandImpact);
    element("exact-a").textContent = band.exactA + " mK";
    element("exact-b").textContent = band.exactB + " mK";
    element("exact-area").textContent = band.exactWeight;
    const omission = updateOmission(index);

    if (announce) {
      element("live").textContent = band.label + ". " + gapText +
        " Contribution by area: " + signed(band.areaImpact) +
        "; with equal bands: " + signed(band.bandImpact) + "." + (omission ? " " + omission : "");
    }
  }

  selector.addEventListener("input", () => selectBand(selector.valueAsNumber, true));
  function step(delta) {
    const position = selector.valueAsNumber + delta;
    if (position >= 1 && position <= bands.length) selectBand(position, true);
  }
  previous.addEventListener("click", () => step(-1));
  next.addEventListener("click", () => step(1));
  document.querySelectorAll("[data-temperature-band]").forEach(button => {
    button.addEventListener("click", () => selectBand(Number(button.dataset.temperatureBand), true));
  });

  const updateOmission = typeof BigInt === "function" && element("multiplier")
    ? initializeSensitivity() : () => "";
  selectBand(selector.valueAsNumber, false);
  element("controls").hidden = false;

  function initializeSensitivity() {
    const zero = BigInt(0);
    const one = BigInt(1);
    const two = BigInt(2);
    const ten = BigInt(10);
    const hundred = BigInt(100);
    const thousand = BigInt(1000);
    const fixedFactors = {
      area: ratio(one),
      four: ratio(BigInt(4)),
      five: ratio(BigInt(5))
    };

    function ratio(numerator, denominator = one) {
      return {numerator, denominator};
    }

    function parseRatio(text) {
      const [numerator, denominator = "1"] = text.split("/");
      return ratio(BigInt(numerator), BigInt(denominator));
    }

    function magnitude(integer) {
      return integer < zero ? -integer : integer;
    }

    function gcd(left, right) {
      while (right !== zero) {
        [left, right] = [right, left % right];
      }
      return left;
    }

    function commonDenominator(values) {
      return values.reduce((common, {denominator}) => common / gcd(common, denominator) * denominator, one);
    }

    function atDenominator(value, denominator) {
      return value.numerator * (denominator / value.denominator);
    }

    function fractionText(value) {
      const common = gcd(magnitude(value.numerator), value.denominator);
      const numerator = String(value.numerator / common);
      const denominator = value.denominator / common;
      return denominator === one ? numerator : numerator + "/" + denominator;
    }

    function decimalMagnitude(value, places) {
      const scale = ten ** BigInt(places);
      const scaled = magnitude(value.numerator) * scale;
      const rounded = (two * scaled + value.denominator) / (two * value.denominator);
      const digits = String(rounded).padStart(places + 1, "0");
      return digits.slice(0, -places) + "." + digits.slice(-places);
    }

    function closerMonth(value) {
      return value.numerator > zero ? "January 2020" : "January 2021";
    }

    function outcome(value) {
      if (value.numerator === zero) return "The two Januaries are exactly tied (0 mK).";
      const amount = magnitude(value.numerator) * thousand < value.denominator
        ? "less than 0.001 mK" : decimalMagnitude(value, 3) + " mK";
      return closerMonth(value) + " is closer by " + amount + ".";
    }

    const exactInputs = bands.map(band => ({
      label: band.label,
      weight: parseRatio(band.exactWeight),
      a: parseRatio(band.exactA),
      b: parseRatio(band.exactB)
    }));
    // In common integer units, neither a weighted sum nor its sign needs rounding.
    const areaUnit = commonDenominator(exactInputs.map(band => band.weight));
    const errorUnit = commonDenominator(exactInputs.flatMap(band => [band.a, band.b]));
    const contributions = exactInputs.map(({label, weight, a, b}) => {
      const area = atDenominator(weight, areaUnit);
      const delta = area * (atDenominator(b, errorUnit) - atDenominator(a, errorUnit));
      return {label, area, delta};
    });

    function summarize(omission) {
      const total = {area: zero, delta: zero, boostedArea: zero, boostedDelta: zero, boostedCount: 0};
      for (const band of contributions) {
        if (band === omission) continue;
        if (band.delta < zero) {
          total.boostedArea += band.area;
          total.boostedDelta += band.delta;
          total.boostedCount += 1;
        } else {
          total.area += band.area;
          total.delta += band.delta;
        }
      }
      return total;
    }

    function reweight(total, factor) {
      const boostedArea = total.boostedArea * factor.numerator;
      const area = total.area * factor.denominator + boostedArea;
      const delta = total.delta * factor.denominator + total.boostedDelta * factor.numerator;
      return {margin: ratio(delta, area * errorUnit), boostedShare: ratio(boostedArea, area)};
    }

    const allBands = summarize();
    const removals = contributions.map((band, index) => {
      const total = summarize(band);
      return {band, index, total, margin: reweight(total, fixedFactors.area).margin};
    });
    const minimum = removals.reduce((lowest, current) =>
      current.margin.numerator * lowest.margin.denominator < lowest.margin.numerator * current.margin.denominator
        ? current : lowest);
    const reversals = removals.filter(({margin}) => margin.numerator < zero).length;
    const ties = removals.filter(({margin}) => margin.numerator === zero).length;
    const summary = reversals === 0 ? "None of the 36 removals reverses the ranking."
      : reversals + " of the 36 removals reverse the ranking.";
    const tieSummary = ties ? " Ties: " + ties + "." : "";
    element("omit-summary").textContent = summary + tieSummary +
      " The smallest margin is after removing " + minimum.band.label + ": " + outcome(minimum.margin);
    element("exact-omit-min").textContent = fractionText(minimum.margin) + " mK";

    const combine = element("combine-omit");
    const choices = element("multiplier-options");
    const bar = element("margin-bar");
    const download = element("save-calculation");
    const canDownload = download && "download" in download && typeof Blob === "function" &&
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function" && typeof URL.revokeObjectURL === "function";
    let choice = choices.querySelector("input:checked").value;
    let selected = removals[selector.valueAsNumber - 1];

    function currentCalculation() {
      const omitted = combine.checked;
      const total = omitted ? selected.total : allBands;
      const tie = ratio(total.delta, -total.boostedDelta);
      const floor = (tie.numerator * hundred) / tie.denominator;
      const exactHundredth = tie.numerator * hundred % tie.denominator === zero;
      const factors = {
        ...fixedFactors,
        below: ratio(exactHundredth ? floor - one : floor, hundred),
        tie,
        above: ratio(floor + one, hundred)
      };
      const factor = factors[choice];
      return {omitted, total, tie, factor, ...reweight(total, factor)};
    }

    function exactResult(margin) {
      const sign = margin.numerator > zero ? "+" : "";
      const result = margin.numerator === zero ? "exact tie" : closerMonth(margin) + " is closer";
      return sign + fractionText(margin) + " mK (" + result + ")";
    }

    function calculationMarkdown({omitted, tie, factor, margin}) {
      const multiplier = fractionText(factor);
      const selection = "row " + (selected.index + 1) + ", " + selected.band.label;
      const fullMargin = reweight(allBands, factor).margin;
      const areaMargin = reweight(allBands, fixedFactors.area).margin;
      const rows = bands.map((band, index) => {
        const isSelected = index === selected.index;
        const label = band.label + (isSelected ? " (selected)" : "");
        let applied = contributions[index].delta < zero ? multiplier : "1";
        if (omitted && isSelected) applied = "0 (excluded)";
        return "| " + [index + 1, label, band.exactA, band.exactB, band.exactWeight, applied].join(" | ") + " |";
      });

      return [
        "# Temperature ranking: sensitivity calculation",
        "",
        "Browser calculation, not a native record.",
        "",
        "Find the saved decision in the ORIGIN source package at `cmd/temperature-history/real-case/case.json`. This note uses the retained band summaries. It does not replay a history and is not a receipt, a restart file, or input to the verifier.",
        "",
        "Reference: January 2022. A is January 2020 and B is January 2021. Errors are within-band mean absolute errors (MAE). The signed margin is the normalized weighted error B − A, in millikelvin (mK). A positive margin favors 2020; a negative margin favors 2021.",
        "",
        "## Selection and exact results",
        "",
        "- Selected band: " + selection + ".",
        "- Active calculation: " + (omitted ? "35 bands; selected band omitted." : "36 bands; no band omitted."),
        "- Exact multiplier x for included bands where B is closer: " + multiplier + ".",
        "- Active margin: " + exactResult(margin) + ".",
        "- Selected band omitted, with original area weighting only: " + exactResult(selected.margin) + ".",
        "- All 36 bands at the same multiplier: " + exactResult(fullMargin) + ".",
        "- All 36 bands by area (x = 1): " + exactResult(areaMargin) + ".",
        "- Multiplier for an exact tie with the active bands: " + fractionText(tie) + ".",
        "",
        "Give each band its original area share times the multiplier in the table: x if B is closer, 1 otherwise, or 0 if omitted. The margin is the sum of those weights times (B − A), divided by the sum of those weights.",
        "",
        "Bands were chosen for upweighting after seeing the errors. These results are exact for the retained, rounded band totals; the ranking at finer input precision is unknown. They do not establish better area weights or forecast skill.",
        "",
        "## Original 36 bands",
        "",
        "| Row | Latitude band | A MAE (mK) | B MAE (mK) | Original area share | Applied multiplier |",
        "| ---: | --- | ---: | ---: | ---: | ---: |",
        ...rows,
        ""
      ].join("\n");
    }

    function refreshDownload(calculation) {
      if (!canDownload) return;

      const previous = download.href;
      const markdown = calculationMarkdown(calculation);
      try {
        download.href = URL.createObjectURL(new Blob([markdown], {type: "text/markdown;charset=utf-8"}));
        download.hidden = false;
      } catch {
        download.removeAttribute("href");
        download.hidden = true;
      }
      if (previous) URL.revokeObjectURL(previous);
    }

    function renderMultiplier() {
      const calculation = currentCalculation();
      const {omitted, total, tie, factor, margin, boostedShare} = calculation;
      const width = decimalMagnitude(margin, 6);
      bar.setAttribute("x", margin.numerator < zero ? "-" + width : "0");
      bar.setAttribute("width", width);

      let factorLabel;
      if (choice === "tie") {
        factorLabel = "the exact tie multiplier (about " + decimalMagnitude(tie, 6) + "×)";
      } else if (choice === "below" || choice === "above") {
        factorLabel = decimalMagnitude(factor, 2) + "×";
      } else {
        factorLabel = String(factor.numerator) + "×";
      }
      const scope = omitted ? "Without " + selected.band.label : "With all 36 bands";
      const percent = decimalMagnitude(ratio(boostedShare.numerator * hundred, boostedShare.denominator), 2);
      element("multiplier-status").textContent = scope + " at " + factorLabel + ": " + outcome(margin) +
        " The " + total.boostedCount + " bands that favor 2021 receive " + percent + "% of the total weight.";
      element("exact-tie").textContent = fractionText(tie);
      element("exact-multiplier").textContent = fractionText(factor);
      element("exact-margin").textContent = fractionText(margin) + " mK";
      refreshDownload(calculation);
    }

    choices.addEventListener("change", event => {
      if (event.target.name !== "temperature-area-factor") return;
      choice = event.target.value;
      renderMultiplier();
    });
    combine.addEventListener("change", renderMultiplier);

    const counterexamples = element("counterexamples");
    for (const record of removals) {
      if (reweight(record.total, fixedFactors.four).margin.numerator >= zero) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = record.band.label;
      button.setAttribute("aria-label", record.band.label + ": omit this band and set the multiplier to four");
      button.addEventListener("click", () => {
        combine.checked = true;
        choice = "four";
        element("factor-four").checked = true;
        selectBand(record.index + 1, false);
      });
      counterexamples.append(button);
    }

    renderMultiplier();
    element("counterexample-list").hidden = true;
    counterexamples.hidden = false;
    element("omit-reading").hidden = false;
    element("omit-jump").hidden = false;
    element("multiplier").hidden = false;
    element("sensitivity-exact").hidden = false;

    return index => {
      selected = removals[index];
      const omission = "Without " + selected.band.label + ": " + outcome(selected.margin);
      element("omit-result").textContent = omission;
      element("exact-omit-label").textContent = "Margin without " + selected.band.label;
      element("exact-omit").textContent = fractionText(selected.margin) + " mK";
      element("combine-band").textContent = selected.band.label;
      if (combine.checked) renderMultiplier();
      else if (canDownload) refreshDownload(currentCalculation());
      return omission;
    };
  }
})();
