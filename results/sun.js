(() => {
  'use strict';

  const choices = document.getElementById('sun-choices');
  const b23Flux = Number(document.getElementById('sun-b23-value').dataset.flux);
  const equationFlux = Number(document.getElementById('sun-eq20-value').dataset.flux);
  const b23Bar = document.getElementById('sun-b23-bar');
  const equationBar = document.getElementById('sun-eq20-bar');
  const plotDescription = document.getElementById('sun-plot-description');
  const subject = document.getElementById('sun-gap-subject');
  const gapValue = document.getElementById('sun-gap-value');
  const object = document.getElementById('sun-gap-object');
  const absoluteGap = b23Flux - equationFlux;
  const scaleAtReference = 1000;

  function update() {
    const chosen = choices.querySelector('input[name="sun-baseline"]:checked');
    const compareToB23 = chosen.value === 'b23';
    const referenceName = compareToB23 ? 'B23' : 'equation (20)';
    const baseline = compareToB23 ? b23Flux : equationFlux;
    const relativeGap = (100 * absoluteGap / baseline).toFixed(1);

    b23Bar.setAttribute('width', (scaleAtReference * b23Flux / baseline).toFixed(2));
    equationBar.setAttribute('width', (scaleAtReference * equationFlux / baseline).toFixed(2));
    plotDescription.textContent = `Bar lengths relative to ${referenceName} (100%).`;
    subject.textContent = compareToB23 ? 'Equation (20) is ' : 'B23 is ';
    gapValue.textContent = compareToB23 ? `${relativeGap}% lower` : `${relativeGap}% higher`;
    object.textContent = compareToB23 ? ' than B23.' : ' than equation (20).';
  }

  choices.addEventListener('change', update);
  update();
  choices.hidden = false;
})();
