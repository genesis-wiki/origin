(() => {
  "use strict";

  const waitingView = /^[ \t\r\n]*\{[ \t\r\n]*"waiting"[ \t\r\n]*:[ \t\r\n]*(0|[1-9][0-9]*)[ \t\r\n]*\}[ \t\r\n]*$/;

  function element(doc, tag, className, content) {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function showView(doc, frame) {
    const pre = element(doc, "pre", "readout-view");
    pre.append(element(doc, "code", "", frame.view));
    return pre;
  }

  function waitingCount(frame) {
    return frame ? waitingView.exec(frame.view)?.[1] ?? null : null;
  }

  function stepLabel(steps) {
    if (steps.length === 1) return "step " + steps[0];
    const first = steps[0];
    const last = steps[steps.length - 1];
    if (last - first + 1 === steps.length) return "steps " + first + "–" + last;
    return "steps " + steps.join(", ");
  }

  function queueMoment(step) {
    return step === 0 ? "before the first shift" : "after shift " + step;
  }

  function compareQueue(result, pairs) {
    const readings = pairs.map(pair => ({
      step: pair.step,
      original: BigInt(waitingCount(pair.left)),
      revised: BigInt(waitingCount(pair.right)),
    }));
    const first = readings.find(reading => reading.original !== reading.revised);
    const last = readings[readings.length - 1];
    let title = "Queue sizes match at every shared reading";
    let note = "";
    if (first) {
      const fewer = first.revised < first.original;
      const change = fewer ? first.original - first.revised : first.revised - first.original;
      const unit = change === 1n ? "order" : "orders";
      title = change + (fewer ? " fewer " : " more ") + unit + " waiting " + queueMoment(first.step);
    }
    note += (last.step === 0 ? "At the start" : "After shift " + last.step) +
      ": " + last.original + " waiting under the original rule, " + last.revised + " waiting under the revision.";
    const incomplete = last.step - result.cut + 1 !== readings.length ||
      readings.length !== result.left.frames.length || readings.length !== result.right.frames.length;
    if (incomplete) note += " Missing readings are not compared.";
    return { title, note, focus: first ? first.step : last.step, queue: true };
  }

  function compare(result, queue) {
    const revised = new Map(result.right.frames.map(frame => [frame.step, frame]));
    const pairs = result.left.frames
      .filter(frame => revised.has(frame.step))
      .map(frame => ({ step: frame.step, left: frame, right: revised.get(frame.step) }));
    const first = pairs.find(pair => pair.left.view !== pair.right.view);
    const boundary = pairs.length ? stepLabel(pairs.map(pair => pair.step)) : "";
    if ((first?.step ?? null) !== result.firstDifference) {
      return {
        title: "The reported comparison does not match the recorded views",
        note: "Check the individual frames below.",
        focus: result.cut,
      };
    }
    if (queue && pairs.length) return compareQueue(result, pairs);
    if (first) {
      return {
        title: "First visible difference at step " + first.step,
        note: (first.step === result.cut ? "The difference is already visible at the fork. " : "") +
          "Compared " + boundary + ".",
        focus: first.step,
      };
    }
    return {
      title: boundary ? "No visible difference at " + boundary : "No step has a result from both rules.",
      note: "Only views from the same recorded step are compared. Missing views do not count as matches.",
      focus: pairs.length ? pairs[pairs.length - 1].step : result.cut,
    };
  }

  function branchCard(doc, side, label, branch, comparison) {
    const { focus: step, queue } = comparison;
    const last = branch.frames[branch.frames.length - 1];
    const target = branch.frames.find(frame => frame.step === step);
    const lastStep = last ? " Last recorded step: " + last.step + "." : " No recorded views.";
    const statusText = {
      limit: last ? "Ran through step " + last.step + "." : "No recorded views.",
      ended: "The rule ended the run." + lastStep,
      rejected: "The run was rejected." + lastStep,
    };
    let statusLabel = statusText[branch.status];
    if (queue) {
      statusLabel = branch.status === "ended" ? "The run ended " + queueMoment(last.step) + "." :
        last.step === 0 ? "Recorded the starting count." : "Ran through shift " + last.step + ".";
    }

    const card = element(doc, "section", "readout-value readout-value--" + side);
    const status = element(doc, "p", "readout-status", statusLabel);
    status.dataset.status = branch.status;
    card.append(element(doc, "h3", "", label), status);
    if (branch.error) card.append(element(doc, "p", "readout-error", branch.error));
    const stepText = queue ? (step === 0 ? "Before the first shift" : "Shift " + step) :
      target ? "Step " + step : "No recorded view at step " + step + ".";
    card.append(element(doc, "p", "readout-value-step", stepText));
    if (queue) card.append(element(doc, "p", "readout-count", waitingCount(target) + " waiting"));
    else if (target) card.append(showView(doc, target));
    return card;
  }

  function trace(doc, label, frames) {
    const details = element(doc, "details", "readout-trace");
    const bounds = frames.length ? stepLabel(frames.map(frame => frame.step)) : "no recorded views";
    details.append(element(doc, "summary", "", label + " (" + bounds + ")"));
    if (!frames.length) return details;

    const list = element(doc, "ol", "readout-frames");
    for (const frame of frames) {
      const item = element(doc, "li", "readout-frame");
      item.append(element(doc, "h4", "", "Step " + frame.step), showView(doc, frame));
      list.append(item);
    }
    details.append(list);
    return details;
  }

  function show(host, result, preset) {
    const doc = host.ownerDocument;
    const queueViews = preset === true && [result.prefix, result.left.frames, result.right.frames]
      .every(frames => frames.every(frame => waitingCount(frame) !== null));
    const queue = queueViews && [result.left, result.right]
      .every(branch => (branch.status === "limit" || branch.status === "ended") && !branch.error);
    const comparison = compare(result, queue);
    const summary = element(doc, "header", "readout-summary");
    summary.append(element(doc, "h2", "", comparison.title),
      element(doc, "p", "readout-range", comparison.note));

    const values = element(doc, "div", "readout-values");
    values.append(branchCard(doc, "left", "Original rule", result.left, comparison),
      branchCard(doc, "right", "Revised rule", result.right, comparison));

    const plot = queueViews ? window.OriginQueueChart?.make(result) : null;
    const traces = element(doc, "div", "readout-history");
    traces.append(trace(doc, "Before the change", result.prefix),
      trace(doc, "Original branch", result.left.frames),
      trace(doc, "Revised branch", result.right.frames));
    host.replaceChildren(summary, values);
    if (plot) host.append(plot);
    host.append(traces);
  }

  window.OriginReadout = { show };
})();
