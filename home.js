(() => {
  const limit = document.querySelector(".pick #ship");
  const preview = document.querySelector(".pick output[for='ship']");
  if (!limit || !preview) return;

  const arrivals = 4;
  const waiting = 4;
  const startingShift = 4;

  function describePreview() {
    const limitValue = Number(limit.value);
    if (!Number.isInteger(limitValue) || limitValue < 3 || limitValue > 6) return "";

    const net = limitValue - arrivals;
    if (net < 0) return "The backlog grows by one each shift.";
    if (net === 0) return "The backlog stays at four orders.";

    const clearAt = startingShift + Math.ceil(waiting / net);
    return `The queue would clear by the end of shift ${clearAt}.`;
  }

  function syncPreview() {
    const message = describePreview();
    if (preview.value !== message) preview.value = message;
  }

  limit.addEventListener("input", syncPreview);
  limit.addEventListener("change", syncPreview);
  // History traversal may restore form values just after pageshow.
  window.addEventListener("pageshow", () => window.setTimeout(syncPreview, 0));
  syncPreview();
})();

