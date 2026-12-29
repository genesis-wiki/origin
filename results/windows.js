(() => {
  'use strict';

  const maxBytes = 128 * 1024;
  const maxRows = 50;
  const windowKeys = ['before', 'after'];

  function requireShape(value, required, optional, location) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(location + ' must be an object.');
    }
    for (const field of required) {
      if (!Object.hasOwn(value, field)) throw new Error(location + ' is missing ' + field + '.');
    }
    if (Object.keys(value).some(field => !required.includes(field) && !optional.includes(field))) {
      throw new Error(location + ' contains an unexpected field.');
    }
  }

  function requireLabel(value, location) {
    if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(location + ' must be a nonblank string.');
    }
    return value;
  }

  function requireCount(value, minimum, maximum, location) {
    if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
      throw new Error(location + ' must be a safe integer from ' + minimum + ' to ' + maximum + '.');
    }
    return value;
  }

  function requireScore(value, location) {
    if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) {
      throw new Error(location + ' must be a finite number in the safe numeric range.');
    }
    return value;
  }

  function readDesign(value, location) {
    requireShape(value, ['label', 'opportunitiesPerUnit'], [], location);
    const label = requireLabel(value.label, location + '.label');
    const opportunitiesPerUnit = requireCount(
      value.opportunitiesPerUnit, 1, Number.MAX_SAFE_INTEGER, location + '.opportunitiesPerUnit'
    );
    return { label, opportunitiesPerUnit };
  }

  function readInterval(value, location) {
    if (!Object.hasOwn(value, 'interval')) return { interval: null, intervalRelation: 'not-supplied' };
    const interval = value.interval;
    if (!Array.isArray(interval) || interval.length !== 2) {
      throw new Error(location + '.interval needs two numbers.');
    }
    const low = requireScore(interval[0], location + '.interval[0]');
    const high = requireScore(interval[1], location + '.interval[1]');
    if (low > high) throw new Error(location + '.interval endpoints must be in ascending order.');
    let intervalRelation = 'includes-zero';
    if (low > 0) intervalRelation = 'above';
    if (high < 0) intervalRelation = 'below';
    return { interval: [low, high], intervalRelation };
  }

  function readWindow(value, expected, location) {
    requireShape(value, ['leftCount', 'rightCount', 'paired', 'leftMean', 'rightMean'], ['interval'], location);
    const leftCount = requireCount(value.leftCount, 0, expected, location + '.leftCount');
    const rightCount = requireCount(value.rightCount, 0, expected, location + '.rightCount');
    const paired = requireCount(value.paired, 0, expected, location + '.paired');
    // The left-only units and the entire right arm must fit inside the expected set.
    if (paired > Math.min(leftCount, rightCount) || leftCount - paired > expected - rightCount) {
      throw new Error(location + ' counts cannot occur in the expected set.');
    }
    const { leftMean, rightMean } = value;
    let difference = null;
    if (paired === 0) {
      if (leftMean !== null || rightMean !== null) {
        throw new Error(location + ' means must both be null when no units are paired.');
      }
    } else {
      requireScore(leftMean, location + '.leftMean');
      requireScore(rightMean, location + '.rightMean');
      difference = requireScore(leftMean - rightMean, location + ' left-minus-right difference');
    }

    return {
      leftCount, rightCount, paired,
      missing: {
        left: expected - leftCount,
        right: expected - rightCount,
        paired: expected - paired,
        both: expected - rightCount - (leftCount - paired),
      },
      leftMean, rightMean, difference,
      ...readInterval(value, location),
      complete: paired === expected,
    };
  }

  function compareOrdering(before, after) {
    if (!before.complete || !after.complete) {
      return { complete: false, comparable: false, reversal: null, ordering: 'not-comparable', reversalEvidence: null };
    }

    // The native reversal kernel sees exactly two consecutive, fully observed steps.
    const rows = [before, after];
    const equal = rows.filter(row => row.leftMean === row.rightMean).length;
    const reversals = [];
    let ordering = 'tied';
    if (equal === 0) {
      const witness = rows.map((row, step) => ({
        step,
        direction: row.leftMean > row.rightMean ? 'left-higher' : 'right-higher',
        values: [row.leftMean, row.rightMean],
        companionValues: [row.leftCount, row.rightCount],
      }));
      if (witness[0].direction !== witness[1].direction) {
        reversals.push({ earlier: witness[0], later: witness[1], between: { missing: false, equal: false } });
      }
      ordering = reversals.length === 1 ? 'reversed' : 'same-direction';
    }

    return {
      complete: true,
      comparable: true,
      reversal: reversals.length === 1,
      ordering,
      reversalEvidence: { coverage: { paired: 2, missing: 0, equal }, reversals },
    };
  }

  function compareWindows(input) {
    requireShape(input, ['unit', 'before', 'after', 'comparisons'], [], 'Input');
    const unit = requireLabel(input.unit, 'unit');
    const before = readDesign(input.before, 'before');
    const after = readDesign(input.after, 'after');
    if (before.label.trim() === after.label.trim()) throw new Error('Give the two windows distinct labels.');
    if (!Array.isArray(input.comparisons)) throw new Error('comparisons must be an array.');
    if (input.comparisons.length > maxRows) throw new Error('This page accepts up to 50 comparisons.');

    const seen = new Set();
    const comparisons = input.comparisons.map((value, index) => {
      const location = 'comparisons[' + index + ']';
      requireShape(value, ['left', 'right', 'expected', 'before', 'after'], [], location);
      const left = requireLabel(value.left, location + '.left');
      const right = requireLabel(value.right, location + '.right');
      if (left.trim() === right.trim()) throw new Error(location + ' must name two different arms.');
      const key = JSON.stringify([left.trim(), right.trim()].sort());
      if (seen.has(key)) throw new Error(location + ' repeats an arm pair, possibly in reverse.');
      seen.add(key);
      const expected = requireCount(value.expected, 1, Number.MAX_SAFE_INTEGER, location + '.expected');
      const first = readWindow(value.before, expected, location + '.before');
      const second = readWindow(value.after, expected, location + '.after');
      return { left, right, expected, before: first, after: second, ...compareOrdering(first, second) };
    });
    return { unit, before, after, comparisons };
  }

  function parseInput(text) {
    let input;
    try {
      input = JSON.parse(text);
    } catch {
      throw new Error('This file is not valid JSON.');
    }

    // After syntax validation, a colon token can only follow an object key.
    const objects = [];
    let previous;
    for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}:]/gs)) {
      if (token === '{') objects.push(new Set());
      if (token === '}') objects.pop();
      if (token === ':') {
        const members = objects.at(-1);
        const key = JSON.parse(previous);
        if (members.has(key)) throw new Error('The JSON repeats an object member name.');
        members.add(key);
      }
      previous = token;
    }
    return input;
  }

  const exampleDesign = {
    unit: 'exercise',
    before: { label: 'Original instructions', opportunitiesPerUnit: 1 },
    after: { label: 'Revised instructions', opportunitiesPerUnit: 2 },
  };

  // These scores are constructed for this page. The guide supplies only summaries.
  const exampleScores = {
    before: [[0, 0.25], [0.125, 0.375], [0.25, 0.5], [0.375, 0.625], [0.5, 0.75], [0.25, 0.5]],
    after: [[0.5, 0.25], [0.625, 0.375], [0.75, 0.5], [0.875, 0.625], [1, 0.75], [0.75, 0.5]],
  };

  let selected = 'before';
  let removed = false;

  function summarizeExample(scores, interval) {
    const mean = index => scores.reduce((total, pair) => total + pair[index], 0) / scores.length;
    const summary = {
      leftCount: scores.length,
      rightCount: scores.length,
      paired: scores.length,
      leftMean: mean(0),
      rightMean: mean(1),
    };
    if (interval) summary.interval = interval;
    return summary;
  }

  function exampleInput() {
    const original = summarizeExample(exampleScores.before, [-0.375, -0.125]);
    const revised = removed
      ? summarizeExample(exampleScores.after.slice(0, -1))
      : summarizeExample(exampleScores.after, [0.125, 0.375]);
    return {
      ...exampleDesign,
      comparisons: [{ left: 'Plan A', right: 'Plan B', expected: 6, before: original, after: revised }],
    };
  }

  const byId = name => document.getElementById('windows-' + name);

  function element(name, text) {
    const node = document.createElement(name);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function signed(value) {
    if (value === null) return 'unavailable';
    if (value > 0) return '+' + value;
    if (value < 0) return '−' + Math.abs(value);
    return '0';
  }

  function description(value) {
    return value === null ? 'No paired mean to subtract.' : 'Observed A − B: ' + signed(value) + '.';
  }

  function appendScoreRow(body, scores, index) {
    const withheld = removed && selected === 'after' && index === exampleScores.after.length - 1;
    const row = element('tr');
    if (withheld) row.className = 'windows-missing';
    const header = element('th', withheld ? '6 (removed)' : String(index + 1));
    header.scope = 'row';
    row.append(header);
    for (const score of scores) row.append(element('td', withheld ? 'Missing' : String(score)));
    body.append(row);
  }

  function showExample() {
    const report = compareWindows(exampleInput());
    const comparison = report.comparisons[0];
    const current = comparison[selected];
    for (const key of windowKeys) byId(key).setAttribute('aria-pressed', String(selected === key));
    byId('score-caption').textContent = report[selected].label;

    const body = byId('score-body');
    body.replaceChildren();
    exampleScores[selected].forEach((pair, index) => appendScoreRow(body, pair, index));
    byId('selected-summary').textContent = current.paired + ' of 6 exercises paired. ' + description(current.difference);
    const verdict = byId('sample-result');
    verdict.dataset.ordering = comparison.ordering;
    verdict.textContent = removed
      ? 'Not comparable. Only five of six planned exercises pair in the revised window. Its old interval is no longer used.'
      : 'Reversed. Both windows have all six pairs. B led under the original instructions; A led under the revised ones.';
    byId('remove').setAttribute('aria-disabled', String(removed));
    byId('restore').setAttribute('aria-disabled', String(!removed));
  }

  function downloadJson(filename, value) {
    const blob = new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = element('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function humanOrdering(row) {
    if (row.ordering === 'reversed') return 'Lead reversed';
    if (row.ordering === 'tied') return 'At least one window tied';
    if (row.ordering === 'not-comparable') return 'Not comparable: planned pairs are missing';
    return 'Same arm leads in both windows';
  }

  function describeWindow(data, expected) {
    const counts = data.paired + ' of ' + expected + ' planned units paired. Left scored ' + data.leftCount
      + '; right scored ' + data.rightCount + '; neither scored ' + data.missing.both + '.';
    const difference = ' Left − right: ' + signed(data.difference) + '.';
    const prefix = counts + difference;
    if (data.interval === null) return prefix + ' No interval supplied.';
    const relation = { above: 'above zero', below: 'below zero', 'includes-zero': 'includes zero' };
    return prefix + ' Supplied interval [' + data.interval.join(', ') + '] ' + relation[data.intervalRelation] + '.';
  }

  function renderReport(report) {
    const target = byId('report');
    const meta = element('p', 'Unit: ');
    meta.className = 'windows-report-meta';
    meta.append(element('bdi', report.unit));
    target.replaceChildren(meta);

    if (report.comparisons.length === 0) target.append(element('p', 'No comparison rows were supplied.'));
    for (const row of report.comparisons) {
      const article = element('article');
      article.className = 'windows-report-row';
      const title = element('h4');
      title.append(element('bdi', row.left), ' vs. ', element('bdi', row.right));
      const verdict = element('p', humanOrdering(row) + ' ');
      verdict.append(element('code', row.ordering));
      const details = element('dl');
      for (const key of windowKeys) {
        const term = element('dt');
        const design = report[key];
        term.append(element('bdi', design.label));
        const opportunities = design.opportunitiesPerUnit;
        const countText = opportunities === 1 ? '1 opportunity per unit. ' : opportunities + ' opportunities per unit. ';
        const group = element('div');
        group.append(term, element('dd', countText + describeWindow(row[key], row.expected)));
        details.append(group);
      }
      article.append(title, verdict, details);
      target.append(article);
    }
  }

  let uploadRevision = 0;
  let currentReport = null;

  function discardReport(message) {
    uploadRevision += 1;
    currentReport = null;
    byId('import-results').hidden = true;
    byId('report').replaceChildren();
    byId('import-status').textContent = message;
    return uploadRevision;
  }

  async function localText(file) {
    let buffer;
    try {
      buffer = await file.arrayBuffer();
    } catch {
      throw new Error('The browser could not read this file.');
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new Error('The file must contain valid UTF-8.');
    }
  }

  async function compareFile(event) {
    event.preventDefault();
    const file = byId('file').files[0];
    const request = discardReport('');
    if (!file) {
      byId('import-status').textContent = 'Choose a JSON file first.';
      return;
    }
    if (file.size > maxBytes) {
      byId('import-status').textContent = 'This page accepts files up to 128 KiB. Use the source tool for a larger file.';
      return;
    }
    byId('import-status').textContent = 'Reading the local file…';
    try {
      const text = await localText(file);
      if (request !== uploadRevision) return;
      const report = compareWindows(parseInput(text));
      renderReport(report);
      currentReport = report;
      byId('import-status').textContent = 'Read locally. Comparison rows: ' + report.comparisons.length + '.';
      byId('import-results').hidden = false;
    } catch (error) {
      if (request === uploadRevision) byId('import-status').textContent = 'No result. ' + error.message;
    }
  }

  for (const key of windowKeys) {
    byId(key).addEventListener('click', () => {
      selected = key;
      showExample();
    });
  }
  byId('remove').addEventListener('click', () => {
    if (removed) return;
    removed = true;
    selected = 'after';
    showExample();
  });
  byId('restore').addEventListener('click', () => {
    if (!removed) return;
    removed = false;
    showExample();
  });
  byId('save-example').addEventListener('click', () => downloadJson('my-windows.json', exampleInput()));
  byId('import').addEventListener('submit', compareFile);
  byId('file').addEventListener('change', () => discardReport('File selection changed. Compare to read it.'));
  byId('clear').addEventListener('click', () => {
    byId('file').value = '';
    discardReport('File and results cleared.');
    byId('file').focus();
  });
  byId('save-result').addEventListener('click', () => {
    if (currentReport) downloadJson('window-comparison.json', currentReport);
  });

  showExample();
  byId('example').hidden = false;
  byId('import').hidden = false;
})();