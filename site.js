(() => {
  "use strict";

  function enhanceMenu() {
    const toggle = document.getElementById("menu-toggle");
    const label = document.getElementById("menu-label");
    const menu = document.getElementById("menu");
    const mast = toggle?.closest(".mast");
    if (!mast || !label || !menu || !mast.contains(menu) || !window.matchMedia) return;

    const mobile = window.matchMedia("(max-width: 820px)");
    let open = false;

    function setOpen(next) {
      open = next;
      toggle.setAttribute("aria-expanded", String(open));
      label.textContent = open ? "Close" : "Menu";
      menu.hidden = mobile.matches && !open;
    }

    function syncBreakpoint() {
      const focused = document.activeElement;
      if (mobile.matches) {
        toggle.hidden = false;
        setOpen(open || menu.contains(focused));
      } else {
        setOpen(false);
        if (focused === toggle) menu.querySelector("a[href]")?.focus();
        toggle.hidden = true;
      }
    }

    toggle.addEventListener("click", () => {
      if (mobile.matches) setOpen(!open);
    });

    document.addEventListener("click", (event) => {
      if (!open) return;
      const link = event.target.closest?.("a[href]");
      if (!mast.contains(event.target) || (link && menu.contains(link))) setOpen(false);
    });

    document.addEventListener("focusin", (event) => {
      if (open && !mast.contains(event.target)) setOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (!open || event.defaultPrevented || event.key !== "Escape") return;
      event.preventDefault();
      toggle.focus();
      setOpen(false);
    });

    window.addEventListener("blur", () => {
      if (open) setOpen(false);
    });
    window.addEventListener("pageshow", syncBreakpoint);
    watchMediaQuery(mobile, syncBreakpoint);
    syncBreakpoint();
  }

  function watchMediaQuery(query, update) {
    if (query.addEventListener) query.addEventListener("change", update);
    else query.addListener(update);
  }

  function enhanceFilm() {
    const video = document.getElementById("film");
    const button = document.getElementById("film-button");
    const label = document.getElementById("film-label");
    const error = document.getElementById("film-error");
    if (typeof HTMLVideoElement !== "function" || !(video instanceof HTMLVideoElement)
        || !button || !label || !error) return;

    const motion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const connection = navigator.connection;
    const startRatio = 0.65;
    let inView = false;
    let canStartInView = false;
    let allowAuto = true;
    let unavailable = false;
    let hasPlayed = false;
    let origin = null;
    let attempt = 0;

    function syncLabel() {
      button.dataset.originActionState = video.paused || video.ended ? "play" : "pause";
      label.textContent = video.ended ? "Replay" : video.paused ? "Play animation" : "Pause";
    }

    function pause() {
      attempt += 1;
      origin = null;
      if (!video.paused) video.pause();
      syncLabel();
    }

    function showUnavailable() {
      if (unavailable) return;
      unavailable = true;
      pause();
      error.hidden = false;
      button.disabled = true;
      // Reset a previously played video to its authored poster, not a frozen frame.
      if (hasPlayed) video.load();
    }

    function play(source) {
      const request = ++attempt;
      origin = source;

      function onRejection(failure) {
        // A deliberate pause may reject an earlier, superseded play request.
        if (request !== attempt) return;
        origin = null;
        allowAuto = false;
        if (video.error || failure?.name === "NotSupportedError") showUnavailable();
        else if (source === "manual") error.hidden = false;
        syncLabel();
      }

      try {
        video.play()?.catch(onRejection);
      } catch (failure) {
        onRejection(failure);
      }
      syncLabel();
    }

    function updateAuto() {
      const permitted = motion && !motion.matches && !connection?.saveData;
      if (!permitted && origin === "auto") pause();
      if (allowAuto && !unavailable && permitted && canStartInView && !document.hidden
          && origin === null && video.paused && !video.ended) play("auto");
    }

    button.addEventListener("click", () => {
      if (unavailable) return;
      allowAuto = false;
      if (video.paused || video.ended) play("manual");
      else pause();
    });

    video.addEventListener("play", syncLabel);
    video.addEventListener("playing", () => {
      hasPlayed = true;
      if (!unavailable) error.hidden = true;
      syncLabel();
    });
    video.addEventListener("pause", () => {
      if (video.paused && origin === "auto") {
        // A pause not made by the view or visibility handler is a viewer choice.
        allowAuto = false;
        origin = null;
      }
      syncLabel();
    });
    video.addEventListener("ended", () => {
      allowAuto = false;
      if (video.ended) origin = null;
      syncLabel();
    });
    video.addEventListener("error", showUnavailable);

    syncLabel();
    video.controls = false;
    button.hidden = false;
    if (video.error) showUnavailable();

    const observer = typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
        const latest = entries[entries.length - 1];
        if (!latest) return;
        const leftView = inView && !latest.isIntersecting;
        inView = latest.isIntersecting;
        canStartInView = inView && latest.intersectionRatio >= startRatio;
        if (leftView) pause();
        else updateAuto();
      }, { threshold: [0, startRatio] })
      : null;

    function recheckView() {
      if (!observer) return;
      inView = false;
      canStartInView = false;
      observer.takeRecords();
      observer.unobserve(video);
      observer.observe(video);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pause();
      else recheckView();
    });
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) recheckView();
    });
    if (motion) watchMediaQuery(motion, updateAuto);
    connection?.addEventListener?.("change", updateAuto);
    observer?.observe(video);
  }

  function enhancePaperPrint() {
    const button = document.querySelector('button#paper-print[type="button"][hidden]');
    if (!button || typeof window.print !== "function") return;

    button.addEventListener("click", (event) => {
      if (event.isTrusted) window.print();
    });
    button.hidden = false;
  }

  function init() {
    enhanceMenu();
    enhanceFilm();
    enhancePaperPrint();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
