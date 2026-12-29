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

    if (announce) {
      element("live").textContent = band.label + ". " + gapText +
        " Contribution by area: " + signed(band.areaImpact) +
        "; with equal bands: " + signed(band.bandImpact) + ".";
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

  selectBand(selector.valueAsNumber, false);
  element("controls").hidden = false;
})();
