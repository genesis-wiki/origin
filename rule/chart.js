(() => {
  "use strict";
  const domain = "http://www.w3.org/2000/svg";
  const paper = "#f6f1e5", gold = "#efc972", quiet = "#b7b9b4";
  const ink = "#090a0a", line = "#3b3c37";
  let resize = null;
  function clear() {
    if (resize) resize.disconnect();
    resize = null;
  }
  function el(tag, name, text) {
    const node = document.createElement(tag);
    node.className = name;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function svg(parent, tag, attrs, text) {
    const node = document.createElementNS(domain, tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    parent.append(node);
    return node;
  }
  function queue(frames) {
    const values = new Map();
    for (const { step, view } of frames) {
      const match = /^\s*\{\s*"waiting"\s*:\s*(0|[1-9][0-9]{0,5})\s*\}\s*$/.exec(view);
      if (!match || !Number.isInteger(step) || step < 0 || step > 64 || values.has(step)) return null;
      values.set(step, Number(match[1]));
    }
    return values;
  }
  function make(result) {
    clear();
    const common = queue(result.prefix), original = queue(result.left.frames), revised = queue(result.right.frames);
    if (!common || !original || !revised || !common.has(result.cut)) return null;
    const cut = result.cut;
    const last = Math.max(...common.keys(), ...original.keys(), ...revised.keys());
    const peak = Math.max(...common.values(), ...original.values(), ...revised.values());
    const topValue = Math.max(peak, 1);
    let active = result.firstDifference ?? last;
    const figure = el("figure", "queue-plot");
    const caption = el("figcaption", "plot-heading");
    const heading = el("span", "plot-title", "Orders waiting");
    const scrubber = el("span", "plot-control");
    function button(name, label) {
      const control = el("button", "plot-move", label);
      control.type = "button";
      control.setAttribute("aria-label", name);
      return control;
    }
    const prior = button("Previous shift", "←");
    const next = button("Next shift", "→");
    const shift = el("span", "plot-shift");
    scrubber.append(prior, shift, next);
    caption.append(heading, scrubber);
    const legend = el("div", "plot-legend");
    const aText = el("span", "plot-original");
    const bText = el("span", "plot-revised");
    legend.append(aText, bText);
    figure.append(caption, legend);
    const plot = svg(figure, "svg", {
      class: "queue-graph", role: "slider", tabindex: 0, "aria-label": "Inspect orders waiting by shift",
      "aria-valuemin": 0, "aria-valuemax": last, "aria-describedby": "plot-tip"
    });
    const tip = el("p", "plot-tip", "Point, tap or use the arrow keys to compare any shift.");
    tip.id = "plot-tip";
    const spoken = el("span", "plot-spoken");
    spoken.setAttribute("role", "status");
    figure.append(tip, spoken);
    let geometry = null;
    function select(step, announce = false) {
      active = Math.max(0, Math.min(last, step));
      const a = (active < cut ? common : original).get(active);
      const b = (active < cut ? common : revised).get(active);
      const position = "Shift " + active;
      shift.textContent = position;
      prior.disabled = active === 0;
      next.disabled = active === last;
      aText.textContent = "Original: " + (a ?? "no reading");
      bText.textContent = "Revised: " + (b ?? "no reading");
      const description = [position, aText.textContent, bText.textContent].join(". ");
      plot.setAttribute("aria-valuenow", active);
      plot.setAttribute("aria-valuetext", description);
      if (announce) spoken.textContent = description;
      if (!geometry) return;
      const { x, y, top, bottom, width, mark, label } = geometry;
      mark.replaceChildren();
      const cx = x(active);
      const dir = cx < width / 2 ? 1 : -1;
      svg(mark, "line", { x1: cx, x2: cx, y1: top, y2: bottom, stroke: quiet, opacity: .65 });
      function point(value, color, yy, both) {
        if (value === undefined) return;
        const cy = y(value);
        const text = both ? "Both " + value : String(value);
        const w = 18 + text.length * 9;
        const left = dir > 0 ? cx + 14 : cx - w - 14;
        svg(mark, "line", { x1: cx, x2: cx + 14 * dir, y1: cy, y2: yy, stroke: color });
        svg(mark, "rect", { x: left, y: yy - 12, width: w, height: 24, rx: 3, fill: color });
        label(mark, left + w / 2, yy + 5, text, ink, "middle", 14, 650);
        svg(mark, "circle", { cx, cy, r: 5, fill: ink, stroke: color, "stroke-width": 2.5 });
        if (both) svg(mark, "circle", { cx, cy, r: 2.3, fill: gold });
      }
      const clamp = v => Math.min(bottom - 11, Math.max(top + 11, v));
      if (a !== undefined && a === b) point(a, paper, clamp(y(a)), true);
      else {
        let ya = clamp(y(a ?? 0)), yb = clamp(y(b ?? 0));
        if (a !== undefined && b !== undefined && Math.abs(ya - yb) < 30) {
          const center = Math.max(top + 27, Math.min(bottom - 27, (ya + yb) / 2));
          ya = center + (a > b ? -15 : 15);
          yb = center + (a > b ? 15 : -15);
        }
        point(a, paper, ya, false);
        point(b, gold, yb, false);
      }
      if (active > 0 && active < last && cx - x(0) > 25 && x(last) - cx > 25)
        label(mark, cx, bottom + 23, active, paper, "middle", 13, 650);
    }
    function draw() {
      const width = Math.round(figure.clientWidth);
      if (!width || geometry?.width === width) return;
      const height = width < 540 ? 196 : 232;
      const left = 14 + String(topValue).length * 8, right = width - 16;
      const top = 37, bottom = height - 30;
      const x = i => left + (right - left) * i / (last || 1);
      const y = v => bottom - (bottom - top) * v / topValue;
      plot.setAttribute("viewBox", "0 0 " + width + " " + height);
      plot.setAttribute("height", height);
      plot.replaceChildren();
      function label(group, px, py, value, color = quiet, anchor = "middle", size = 13, weight = 400) {
        svg(group, "text", { x: px, y: py, fill: color, "font-size": size, "font-weight": weight, "text-anchor": anchor }, value);
      }
      for (const value of new Set([0, Math.round(topValue / 2), topValue])) {
        svg(plot, "line", { x1: left, x2: right, y1: y(value), y2: y(value), stroke: line });
        label(plot, left - 8, y(value) + 4, value, quiet, "end");
      }
      label(plot, left, bottom + 23, "0");
      if (last) label(plot, right, bottom + 23, last);
      const cx = x(cut);
      const cutLabel = cut === 0 ? "Change at start" : "Change after shift " + cut;
      const labelX = Math.min(width - 88, Math.max(88, cx));
      label(plot, labelX, 16, cutLabel, gold);
      svg(plot, "path", { d: "M" + labelX + " 21 L" + cx + " " + top + " V" + bottom,
        stroke: gold, opacity: .7, fill: "none", "stroke-dasharray": "3 4" });
      function drawSeries(data, color, dashed) {
        let previous = -2, path = "";
        for (const [i, count] of data) {
          path += (previous + 1 === i ? "L" : "M") + x(i) + " " + y(count);
          previous = i;
        }
        const stroke = { d: path, fill: "none", stroke: color, "stroke-width": 2.5, "stroke-linecap": "round", "stroke-linejoin": "round" };
        if (dashed) stroke["stroke-dasharray"] = "6 5";
        svg(plot, "path", stroke);
        for (const [i, count] of data) svg(plot, "circle", { cx: x(i), cy: y(count), r: last > 32 ? 1.3 : 2.5, fill: color });
      }
      drawSeries(common, quiet, false);
      drawSeries(original, paper, false);
      drawSeries(revised, gold, true);
      const mark = svg(plot, "g", { "aria-hidden": "true" });
      geometry = { x, y, left, right, top, bottom, width, mark, label };
      select(active);
    }
    function inspect(event) {
      if (!geometry) return;
      if (event.type === "pointermove" && event.pointerType !== "mouse" && !event.buttons) return;
      const box = plot.getBoundingClientRect();
      if (!box.width) return;
      const { left, right, width } = geometry;
      const px = (event.clientX - box.left) * width / box.width;
      select(Math.round((px - left) * last / (right - left)));
    }
    prior.addEventListener("click", () => select(active - 1, true));
    next.addEventListener("click", () => select(active + 1, true));
    plot.addEventListener("pointerdown", inspect);
    plot.addEventListener("pointermove", inspect);
    plot.addEventListener("keydown", event => {
      const to = { Home: 0, End: last, ArrowLeft: active - 1, ArrowDown: active - 1,
        ArrowRight: active + 1, ArrowUp: active + 1, PageUp: active + 5, PageDown: active - 5 };
      if (Object.hasOwn(to, event.key)) {
        event.preventDefault();
        select(to[event.key]);
      }
    });
    select(active);
    resize = new ResizeObserver(draw);
    resize.observe(figure);
    return figure;
  }
  window.OriginQueueChart = { make, clear };
})();
