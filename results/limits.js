(() => {
  'use strict';

  const tool = document.getElementById('limits-tool');
  if (!tool || typeof BigInt !== 'function') return;

  const form = document.getElementById('limits-form');
  const source = document.getElementById('limits-input-source');
  const result = document.getElementById('limits-result');
  const verdict = document.getElementById('limits-verdict');
  const plot = document.getElementById('limits-plot');
  const plotBand = document.getElementById('limits-plot-band');
  const plotMark = document.getElementById('limits-plot-mark');
  const plotDifference = document.getElementById('limits-plot-difference');
  const fields = [
    { input: document.getElementById('limits-value'), label: 'Value to check' },
    { input: document.getElementById('limits-reference'), label: 'Reference value' },
    { input: document.getElementById('limits-tolerance'), label: 'Allowed difference' }
  ];
  const unitInput = document.getElementById('limits-unit');
  const examples = {
    forcing: {
      values: ['1.9443', '1.95', '0.005', 'W/m²'],
      note: 'Recorded forcing comparison. The value entered here is rounded to four decimal places.'
    },
    freezing: {
      values: ['271350', '271231', '2', 'mK'],
      note: 'Recorded standard-ocean surface comparison. All three entries use whole millikelvin.'
    },
    edge: {
      values: ['0.8', '0.7', '0.1', ''],
      note: 'Unitless practice numbers. Their difference is exactly 0.1, on the upper edge.'
    }
  };
  const places = 12;
  const scale = 10n ** BigInt(places);
  let loaded = 'forcing';

  // Convert all input to the same integer scale before subtracting or comparing.
  function parseDecimal(raw) {
    if (raw.length > 26) return null;
    const match = /^([+−-]?)(?:(\d{1,12})(?:\.(\d{1,12}))?|\.(\d{1,12}))$/.exec(raw.trim());
    if (!match) return null;
    const fraction = (match[3] || match[4] || '').padEnd(places, '0');
    const magnitude = BigInt(match[2] || '0') * scale + BigInt(fraction);
    return match[1] === '-' || match[1] === '−' ? -magnitude : magnitude;
  }

  function formatDecimal(value) {
    const magnitude = value < 0n ? -value : value;
    const whole = magnitude / scale;
    const fraction = String(magnitude % scale).padStart(places, '0').replace(/0+$/, '');
    return `${value < 0n ? '−' : ''}${whole}${fraction ? `.${fraction}` : ''}`;
  }

  function clearError(input) {
    input.removeAttribute('aria-invalid');
    input.removeAttribute('aria-errormessage');
  }

  function showError(input, message) {
    result.dataset.limitsState = 'error';
    plot.hidden = true;
    verdict.textContent = message;
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-errormessage', 'limits-verdict');
    input.focus();
  }

  function drawBand(offset, magnitude, tolerance) {
    // Only the ruler geometry is approximate; the verdict does not use it.
    const widest = magnitude > tolerance ? magnitude : tolerance;
    const extent = widest > 0n ? Number(widest) : 1;
    const halfBand = 263 * Number(tolerance) / extent;
    const mark = 300 + 263 * Number(offset) / extent;
    plotBand.setAttribute('x', String(300 - halfBand));
    plotBand.setAttribute('width', String(2 * halfBand));
    plotMark.setAttribute('transform', `translate(${mark} 0)`);
    plotDifference.setAttribute('d', `M300 56H${mark}`);
    plot.hidden = false;
  }

  function compare() {
    const numbers = fields.map(({ input }) => {
      clearError(input);
      return parseDecimal(input.value);
    });
    const invalid = numbers.indexOf(null);
    if (invalid !== -1) {
      const { input, label } = fields[invalid];
      showError(input, `${label}: enter a plain decimal with no more than 12 digits on each side of the point.`);
      return;
    }

    const [value, reference, tolerance] = numbers;
    if (tolerance < 0n) {
      showError(fields[2].input, 'Allowed difference: enter zero or a positive number.');
      return;
    }

    const unit = unitInput.value.trim().slice(0, 16);
    const withUnit = (quantity) => `${formatDecimal(quantity)}${unit ? ` ${unit}` : ''}`;
    const offset = value - reference;
    const magnitude = offset < 0n ? -offset : offset;
    const margin = tolerance - magnitude;
    const direction = offset < 0n ? 'below' : 'above';
    let summary = `Inside the band, with ${withUnit(margin)} to the nearest edge.`;
    if (margin === 0n) {
      summary = tolerance === 0n ? 'Exact match at zero tolerance.' : 'On the edge. This counts as inside.';
    } else if (margin < 0n) {
      summary = `Outside the band: ${withUnit(-margin)} ${direction} its ${offset < 0n ? 'lower' : 'upper'} edge.`;
    }
    result.dataset.limitsState = margin < 0n ? 'outside' : 'inside';
    verdict.textContent = `${summary} Value minus reference: ${offset > 0n ? '+' : ''}${withUnit(offset)}. Allowed band: ${withUnit(reference - tolerance)} to ${withUnit(reference + tolerance)}.`;
    drawBand(offset, magnitude, tolerance);
  }

  function loadExample(example) {
    loaded = example;
    const { values, note } = examples[example];
    fields.forEach(({ input }, index) => { input.value = values[index]; });
    unitInput.value = values[3];
    source.textContent = note;
    compare();
  }

  for (const button of tool.querySelectorAll('[data-limits-example]')) {
    button.addEventListener('click', () => loadExample(button.dataset.limitsExample));
  }
  form.addEventListener('input', (event) => {
    clearError(event.target);
    if (result.dataset.limitsState === 'pending') return;
    source.textContent = 'Edited values. This is your comparison, not a new result for the recorded example.';
    result.dataset.limitsState = 'pending';
    plot.hidden = true;
    verdict.textContent = 'Inputs changed. Check the difference to update the result.';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    compare();
  });
  form.addEventListener('reset', (event) => {
    event.preventDefault();
    loadExample(loaded);
  });
  loadExample(loaded);
  tool.hidden = false;
})();
