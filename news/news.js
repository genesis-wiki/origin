(() => {
  "use strict";

  const downloads = document.querySelector("#downloads");
  if (!downloads) return;

  const checksumLink = downloads.querySelector("#download-checksums");
  const checksumScope = downloads.querySelector("#checksum-scope");
  const packages = [...downloads.querySelectorAll("[data-package]")];
  const copyButtons = packages.map((row) => row.querySelector("[data-copy-steps]"));
  const resetCopy = [];
  let copying = false;

  function text(element) {
    return element.textContent.trim().replace(/\s+/g, " ");
  }

  function setCopying(pending) {
    copying = pending;
    for (const button of copyButtons) {
      if (pending) {
        button.setAttribute("aria-disabled", "true");
      } else {
        button.removeAttribute("aria-disabled");
      }
    }
  }

  for (const [index, row] of packages.entries()) {
    const downloadLink = row.querySelector("[data-package-link]");
    const filename = row.querySelector("[data-filename]");
    const name = downloadLink.querySelector("strong");
    const details = row.querySelector("details");
    const platforms = row.querySelector("[data-platforms]");
    const guides = [...row.querySelectorAll("[data-guide]")];
    const comparison = row.querySelector("[data-compare]");
    const entry = row.querySelector("[data-entry]");
    const copy = copyButtons[index];
    const label = copy.querySelector("[data-copy-label]");
    const status = row.querySelector("[data-copy-status]");
    const fallback = row.querySelector("[data-copy-fallback]");
    const manual = fallback.querySelector("textarea");
    let activeGuide = guides[0];
    let revision = 0;

    function clearCopy() {
      revision += 1;
      label.textContent = "Copy steps";
      delete copy.dataset.copyState;
      status.textContent = "";
      fallback.hidden = true;
      manual.value = "";
    }

    function updateGuide() {
      const shell = platforms.querySelector("[data-platform]:checked").value;
      for (const guide of guides) {
        guide.hidden = guide.dataset.guide !== shell;
        if (!guide.hidden) activeGuide = guide;
      }
      clearCopy();
    }

    function instructions() {
      const shell = text(activeGuide.querySelector("[data-shell]"));
      const command = activeGuide.querySelector("[data-command]").textContent.trim();
      const steps = [
        downloads.dataset.version + " — " + text(name),
        "Instructions, not a shell script.",
        "",
        "Archive: " + text(filename),
        downloadLink.href,
        "",
        "Checksum list (SHA256SUMS):",
        checksumLink.href,
        "",
        "1. From the folder containing the archive, run this in " + shell + " to display its SHA-256:",
        command,
        "",
        "2. " + text(comparison),
        text(checksumScope),
        "",
        "3. " + text(entry),
      ];
      if (row.dataset.package === "source") {
        steps.push(
          "",
          "Example for a new sibling module (go.mod directives, not shell commands):",
          "require github.com/origin-realm/origin v0.0.0",
          "replace github.com/origin-realm/origin => ../origin",
        );
      }
      return steps.join("\n");
    }

    if (platforms) {
      platforms.addEventListener("change", updateGuide);
      updateGuide();
      platforms.hidden = false;
    }

    resetCopy.push(clearCopy);
    details.addEventListener("toggle", () => {
      if (!details.open) clearCopy();
    });

    copy.addEventListener("click", async () => {
      if (copying || !details.open) return;

      for (const reset of resetCopy) reset();
      const requestRevision = revision;
      const value = instructions();
      const initiatingFocus = document.activeElement;
      setCopying(true);
      status.textContent = "Copying steps…";

      try {
        await navigator.clipboard.writeText(value);
        if (revision !== requestRevision || !details.open) return;
        copy.dataset.copyState = "copied";
        label.textContent = "Copied";
        status.textContent = "Steps copied.";
      } catch {
        if (revision !== requestRevision || !details.open) return;
        status.textContent = "Could not copy automatically. Copy the instructions below.";
        manual.value = value;
        fallback.hidden = false;
        if (document.activeElement === initiatingFocus || document.activeElement === copy) {
          manual.focus();
          manual.select();
        }
      } finally {
        setCopying(false);
      }
    });

    row.querySelector("[data-copy-controls]").hidden = false;
  }
})();
