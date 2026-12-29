(() => {
  "use strict";

  const element = (id) => document.getElementById("rounding-" + id);
  const indexInput = element("index");
  const signInputs = document.querySelectorAll('input[name="rounding-sign"]');
  const endpointInputs = document.querySelectorAll('input[name="rounding-endpoint"]');

  // BigInt unit: the smallest positive binary64 number, 2^-1074.
  // In this single exponent range, the significand advances once per 2^2045 units.
  const wordBase = 0x7fe0000000000000n;
  const hiddenBit = 1n << 52n;
  const stepShift = 2045n;
  const step = 1n << stepShift;
  const halfway = step >> 1n;

  function nearestWord(units) {
    const significand = units >> stepShift;
    const remainder = units - (significand << stepShift);
    const odd = (significand & 1n) === 1n;
    const advance = remainder > halfway || (remainder === halfway && odd);
    return wordBase + significand - hiddenBit + (advance ? 1n : 0n);
  }

  function exactCase(index, sign) {
    const sourceAddend = (index & 1n) === 0n ? -1n : 1n;
    const addend = sign === "source" ? sourceAddend : sign === "minus" ? -1n : 1n;
    const fraction = 2n * index + 1n;
    // b = 3/2 exactly. Shift by one less so the product is still integral in these units.
    const product = ((hiddenBit + fraction) * 3n) << (stepShift - 1n);
    const sum = product + addend;
    const lowerSignificand = product >> stepShift;
    const lowerUnits = lowerSignificand << stepShift;
    const lowerWord = wordBase + lowerSignificand - hiddenBit;
    const upperWord = lowerWord + 1n;
    const roundedProduct = nearestWord(product);
    const roundedProductUnits = (roundedProduct - wordBase + hiddenBit) << stepShift;

    return {
      aWord: wordBase + fraction,
      cWord: addend < 0n ? 0x8000000000000001n : 1n,
      addend,
      source: addend === sourceAddend,
      lowerWord,
      upperWord,
      lowerSignificand,
      productOffset: product - lowerUnits,
      sumOffset: sum - lowerUnits,
      fma: nearestWord(sum),
      muladd: nearestWord(roundedProductUnits + addend),
    };
  }

  function setText(id, value) {
    const target = element(id);
    if (target.textContent !== value) {
      target.textContent = value;
    }
  }

  function formatWord(word) {
    return word.toString(16).padStart(16, "0");
  }

  function formatParity(word) {
    return (word & 1n) === 1n ? "Odd last bit: 1" : "Even last bit: 0";
  }

  function formatMidpointOffset(units) {
    const difference = units - halfway;
    if (difference === 0n) {
      return "2^2044";
    }
    return "2^2044 " + (difference < 0n ? "− " + (-difference) : "+ " + difference);
  }

  function selectedValue(inputs) {
    return Array.from(inputs).find((input) => input.checked).value;
  }

  function resultLabel(isFma, isMulAdd) {
    if (isFma && isMulAdd) {
      return "Both results";
    }
    if (isFma) {
      return "FMA result";
    }
    return isMulAdd ? "MulAdd result" : "";
  }

  function render() {
    if (!/^[0-9]{1,5}$/.test(indexInput.value)) {
      indexInput.setAttribute("aria-invalid", "true");
      setText("error", "Enter a whole number from 0 to 99,999.");
      element("readout").hidden = true;
      return;
    }

    indexInput.removeAttribute("aria-invalid");
    setText("error", "");
    element("readout").hidden = false;

    const index = BigInt(indexInput.value);
    const data = exactCase(index, selectedValue(signInputs));
    const upperSelected = selectedValue(endpointInputs) === "upper";
    const distance = upperSelected ? step - data.sumOffset : data.sumOffset;
    const selectedSide = upperSelected ? "upper" : "lower";
    const fmaLower = data.fma === data.lowerWord;
    const muladdLower = data.muladd === data.lowerWord;
    const agrees = data.fma === data.muladd;
    const sourceLabel = data.source ? "Source row" : "Opposite-sign control (not a source row)";
    const signLabel = data.addend < 0n ? "−δ" : "+δ";
    const differenceLabel = distance < halfway ? "less" : "more";

    setText("case-note", "Case " + index.toLocaleString("en-US") + " · " + sourceLabel + " · Addend " + signLabel);
    setText("lower-word", formatWord(data.lowerWord));
    setText("upper-word", formatWord(data.upperWord));
    setText("lower-parity", formatParity(data.lowerWord));
    setText("upper-parity", formatParity(data.upperWord));
    setText("lower-result", resultLabel(fmaLower, muladdLower));
    setText("upper-result", resultLabel(!fmaLower, !muladdLower));
    setText("distance", "The exact sum is " + formatMidpointOffset(distance) + " units of δ from the " + selectedSide
      + " endpoint: one unit " + differenceLabel + " than half the gap.");
    setText("lower-significand", "0x" + data.lowerSignificand.toString(16));
    setText("product-offset", formatMidpointOffset(data.productOffset));
    setText("sum-offset", formatMidpointOffset(data.sumOffset));
    setText("fma-side", fmaLower ? "Lower endpoint" : "Upper endpoint");
    setText("muladd-side", muladdLower ? "Lower endpoint" : "Upper endpoint");
    setText("fma-word", formatWord(data.fma));
    setText("muladd-word", formatWord(data.muladd));
    setText("comparison", agrees
      ? "Both paths choose the " + (fmaLower ? "lower" : "upper") + " endpoint."
      : (fmaLower ? "FMA selects lower; MulAdd selects upper." : "FMA selects upper; MulAdd selects lower.")
        + " The answers are one representable step apart.");
    setText("a-word", formatWord(data.aWord));
    setText("c-word", formatWord(data.cWord));
  }

  function chooseIndex(value) {
    indexInput.value = value;
    render();
  }

  element("first-odd").addEventListener("click", () => chooseIndex("1"));
  element("last").addEventListener("click", () => chooseIndex("99999"));
  element("reset").addEventListener("click", () => {
    signInputs[0].checked = true;
    endpointInputs[0].checked = true;
    chooseIndex("0");
  });
  indexInput.addEventListener("input", render);
  signInputs.forEach((input) => input.addEventListener("change", render));
  endpointInputs.forEach((input) => input.addEventListener("change", render));

  render();
  element("controls").hidden = false;
  element("inspect").hidden = false;
})();
