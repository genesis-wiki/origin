(() => {
  'use strict';

  const docs = document.querySelector('.docs');
  if (!docs) return;

  const toolbar = docs.querySelector('.docs-topbar-inner');
  const controlArt = docs.querySelector('.docs-control-art')?.content;
  const menu = docs.querySelector('.docs-nav-panel');
  const contents = docs.querySelector('.docs-toc-panel');
  const mobile = window.matchMedia('(max-width: 60rem)');
  const landing = docs.classList.contains('docs-landing');
  const collapsible = () => landing || mobile.matches;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function setGlyph(control, name) {
    const glyph = controlArt?.querySelector(`.ai-${name}`)?.cloneNode(true);
    if (!glyph) return;
    const current = control.querySelector('.atlas-icon');
    if (current) current.replaceWith(glyph);
    else control.prepend(glyph);
    control.classList.add('docs-has-glyph');
  }

  function button(className, text, glyph) {
    const node = element('button', className);
    node.type = 'button';
    node.append(element('span', '', text));
    setGlyph(node, glyph);
    return node;
  }

  function focusPanel(panel) {
    panel.open = true;
    requestAnimationFrame(() => panel.querySelector('summary').focus({ preventScroll: true }));
  }

  function setupNavigation() {
    const panels = [menu, contents].filter(Boolean);
    for (const panel of panels) {
      panel.parentElement.id ||= panel === menu ? 'docs-navigation' : 'docs-contents';
      const summary = panel.querySelector('summary');
      panel.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.isComposing || !collapsible() || !panel.open) return;
        event.preventDefault();
        panel.open = false;
        summary.focus();
      });
    }
    const panelHash = (panel) => `#${panel.parentElement.id}`;
    const updatePanels = () => {
      for (const panel of panels) panel.open = !collapsible() || panelHash(panel) === location.hash;
    };
    updatePanels();
    mobile.addEventListener('change', updatePanels);
    window.addEventListener('hashchange', () => {
      for (const panel of panels) {
        if (panelHash(panel) === location.hash) panel.open = true;
      }
    });

    if (!contents) return;
    const links = Array.from(contents.querySelectorAll('a[href^="#"]'));
    const updateLocation = () => {
      for (const link of links) {
        if (link.hash === location.hash) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      }
    };
    contents.addEventListener('click', (event) => {
      const link = event.target.closest('a[href^="#"]');
      if (link && collapsible() && plainClick(event)) {
        contents.open = false;
        focusLinkedHeading(link.hash);
      }
    });
    updateLocation();
    window.addEventListener('hashchange', updateLocation);
  }

  function plainClick(event) {
    return event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
  }

  function focusLinkedHeading(hash) {
    let id;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const target = document.getElementById(id);
    if (!target?.closest('.docs-article')) return;
    // Let the link update the fragment and scroll before moving keyboard focus.
    requestAnimationFrame(() => {
      if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
      target.focus({ preventScroll: true });
    });
  }

  function selectCode(code) {
    const selection = window.getSelection();
    if (!selection) return false;
    const range = document.createRange();
    range.selectNodeContents(code);
    selection.removeAllRanges();
    selection.addRange(range);
    return selection.toString() === code.textContent;
  }

  function setupCode() {
    let operation = 0;
    for (const code of docs.querySelectorAll('.docs-article pre > code')) {
      if (!code.textContent.trim()) continue;
      const pre = code.parentElement;
      if (!pre.hasAttribute('tabindex')) pre.tabIndex = 0;
      if (!pre.hasAttribute('aria-label')) pre.setAttribute('aria-label', 'Code example');

      const copy = button('docs-copy', 'Copy code', 'copy');
      const status = element('span', 'docs-copy-status');
      status.setAttribute('role', 'status');
      const controls = element('div', 'docs-code-toolbar');
      controls.append(status, copy);
      const block = element('div', 'docs-code-block');
      pre.replaceWith(block);
      block.append(controls, pre);

      copy.addEventListener('click', async () => {
        const attempt = ++operation;
        status.textContent = '';
        setGlyph(copy, 'copy');
        try {
          await navigator.clipboard.writeText(code.textContent);
        } catch {
          if (attempt !== operation) return;
          status.textContent = selectCode(code)
            ? 'Code selected. Press Ctrl+C or ⌘C to copy.'
            : 'Clipboard unavailable. Select and copy the code manually.';
          return;
        }
        if (attempt !== operation) return;
        setGlyph(copy, 'copied');
        status.textContent = 'Copied to clipboard.';
      });
    }
  }

  function searchTerms(query) {
    const words = query.toLowerCase().match(/[\p{L}\p{N}]+(?:[_.-][\p{L}\p{N}]+)*/gu);
    return Array.from(new Set(words || []));
  }

  function localSearchHref(url, base) {
    if (typeof url !== 'string' || !url.trim()) return '';
    try {
      const target = new URL(url, base);
      if (target.protocol !== base.protocol || target.host !== base.host || !target.pathname.startsWith(base.pathname)) return '';
      const relative = target.pathname.slice(base.pathname.length);
      for (const segment of relative.split('/')) {
        const name = decodeURIComponent(segment);
        if (name.includes('/') || name.includes('\\') || name.includes(':') || name.endsWith('.') || name.endsWith(' ')) return '';
      }
      return target.href;
    } catch {
      return '';
    }
  }

  function catalogPath(value) {
    if (typeof value !== 'string') return '';
    const path = value.trim().replace(/^\.\//, '');
    const segments = path.split('/');
    return segments.every((part) => /^[\w][\w.-]*$/.test(part) && !part.endsWith('.')) ? path : '';
  }

  function prepareCatalog(entries, base) {
    const paths = new Map();
    if (!Array.isArray(entries)) return paths;
    for (const entry of entries) {
      const { directory, importPath, kind, title, url } = entry || {};
      if (kind !== 'package' && kind !== 'command') continue;
      const path = catalogPath(directory);
      const href = localSearchHref(url, base);
      if (!path || !href || typeof title !== 'string' || !title.trim()) continue;
      const packageImport = kind === 'package' ? catalogPath(importPath) : '';
      const label = kind === 'package' ? 'Go package' : 'Command directory';
      const result = { href, name: path, path: `${label} · ${title}`, summary: packageImport };
      paths.set(path, result);
      if (packageImport) paths.set(packageImport, result);
    }
    return paths;
  }

  function prepareSearch(index) {
    if (!index || !Array.isArray(index.sections)) return null;
    let base;
    try {
      base = new URL(index.base);
    } catch {
      return null;
    }
    if (base.protocol !== location.protocol || base.host !== location.host || !base.pathname.endsWith('/')) return null;
    const sections = index.sections.flatMap((section) => {
      const { title, heading, text, group, url } = section || {};
      if (typeof title !== 'string' || !title.trim()) return [];
      const href = localSearchHref(url, base);
      if (!href) return [];
      const name = typeof heading === 'string' && heading.trim() ? heading : title;
      const summary = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
      const path = [group, title === name ? '' : title].filter(Boolean).join(' / ');
      return [{
        href,
        name,
        path,
        summary,
        headingKey: name.toLowerCase(),
        titleKey: title.toLowerCase(),
        summaryKey: summary.toLowerCase(),
      }];
    });
    return { sections, catalog: prepareCatalog(index.catalog, base) };
  }

  function scoreSection(section, terms) {
    const { headingKey, titleKey, summaryKey } = section;
    let score = 0;
    for (const term of terms) {
      if (headingKey === term) score += 14;
      else if (headingKey.includes(term)) score += 7;
      else if (summaryKey.includes(term)) score += 3;
      else if (titleKey.includes(term)) score += 1;
      else return 0;
    }
    if (terms.length > 1 && headingKey.includes(terms.join(' '))) score += 9;
    return score;
  }

  function matchingCatalogResult(path, catalog, sections) {
    const entry = catalog.get(path);
    if (!entry) return null;
    const page = entry.href.split('#')[0];
    const key = path.toLowerCase();
    const matches = sections.filter((section) => section.href.split('#')[0] === page && (
      section.headingKey.includes(key) || section.summaryKey.includes(key)
    ));
    const source = matches.find((section) => section.href === entry.href) || matches[0];
    return source ? { ...entry, href: source.href, summary: source.summary } : null;
  }

  function highlightPattern(terms) {
    const longestFirst = [...terms].sort((a, b) => b.length - a.length);
    const escaped = longestFirst.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(escaped.join('|'), 'giu');
  }

  function markedText(node, text, pattern) {
    let offset = 0;
    for (const match of text.matchAll(pattern)) {
      node.append(text.slice(offset, match.index), element('mark', '', match[0]));
      offset = match.index + match[0].length;
    }
    node.append(text.slice(offset));
  }

  function makeExcerpt(text, pattern) {
    const firstMatch = text.matchAll(pattern).next().value;
    const matchIndex = firstMatch?.index ?? 0;
    const start = Math.max(0, matchIndex - 54);
    const end = Math.max(start + 180, matchIndex + (firstMatch?.[0].length || 0) + 30);
    const excerpt = text.slice(start, end).trim();
    return `${start ? '…' : ''}${excerpt}${end < text.length ? '…' : ''}`;
  }

  function searchResult(section, pattern) {
    const row = element('li');
    const link = element('a');
    link.href = section.href;
    const title = element('span', 'docs-search-result-title');
    markedText(title, section.name, pattern);
    link.append(title);
    if (section.path) {
      const path = element('span', 'docs-search-result-path');
      markedText(path, section.path, pattern);
      link.append(path);
    }
    if (section.summary) {
      const excerpt = element('span', 'docs-search-result-excerpt');
      markedText(excerpt, makeExcerpt(section.summary, pattern), pattern);
      link.append(excerpt);
    }
    row.append(link);
    return row;
  }

  function setupSearch() {
    if (!toolbar) return;
    const index = prepareSearch(globalThis.originDocsSearch);
    if (!index) return;
    const { sections, catalog } = index;
    const dialog = element('dialog', 'docs-search-dialog');
    if ((!sections.length && !catalog.size) || typeof dialog.showModal !== 'function') return;

    dialog.id = 'docs-search-dialog';
    dialog.setAttribute('aria-labelledby', 'docs-search-title');
    const open = button('docs-tool docs-search-open', 'Search', 'search');
    open.setAttribute('aria-haspopup', 'dialog');
    open.setAttribute('aria-controls', dialog.id);
    open.setAttribute('aria-keyshortcuts', '/ Control+K Meta+K');
    const shortcut = element('kbd', '', '/');
    shortcut.setAttribute('aria-hidden', 'true');
    open.append(shortcut);
    const heading = element('h2', '', 'Search documentation');
    heading.id = 'docs-search-title';
    const close = button('docs-tool docs-search-close', 'Close', 'close');
    const head = element('div', 'docs-search-head');
    head.append(heading, close);
    const input = element('input');
    input.id = 'docs-search-query';
    input.type = 'search';
    input.maxLength = 240;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const label = element('label', 'docs-sr-only', 'Search all documentation');
    label.htmlFor = input.id;
    const field = element('div', 'docs-search-field');
    field.append(label, input);
    const status = element('p', 'docs-search-status');
    status.setAttribute('role', 'status');
    const results = element('ol', 'docs-search-results');
    results.setAttribute('aria-label', 'Search results');
    const help = element('div', 'docs-search-help');
    const browse = element('a', 'docs-tool docs-search-browse', 'Browse documentation');
    if (menu) {
      browse.href = `#${menu.parentElement.id}`;
      help.append(browse);
    }
    dialog.append(head, field, status, results, help);
    docs.append(dialog);
    const markdown = toolbar.querySelector('.docs-markdown');
    toolbar.insertBefore(open, markdown);

    function renderResults() {
      results.replaceChildren();
      const terms = searchTerms(input.value);
      help.hidden = !menu;
      if (!terms.length) {
        status.textContent = catalog.size
          ? 'Search guides or paste a package path.'
          : 'Type a command, an API name, or a phrase.';
        return;
      }

      const path = catalogPath(input.value);
      const exact = matchingCatalogResult(path, catalog, sections);
      const ranked = sections.map((section) => ({ section, score: scoreSection(section, terms) }))
        .filter(({ section, score }) => score > 0 && section.href !== exact?.href)
        .sort((left, right) => right.score - left.score);
      const count = ranked.length + (exact ? 1 : 0);
      if (!count) {
        status.textContent = 'No matches. Try fewer words or a different name.';
        return;
      }

      const limit = 24;
      const pattern = highlightPattern(terms);
      const visible = ranked.slice(0, limit - (exact ? 1 : 0)).map(({ section }) => searchResult(section, pattern));
      if (exact) visible.unshift(searchResult(exact, highlightPattern([path])));
      results.append(...visible);
      help.hidden = true;
      if (count > limit) status.textContent = `Showing ${limit} of ${count} matches.`;
      else status.textContent = `${count} ${count === 1 ? 'match' : 'matches'}.`;
    }

    let returnFocus;
    function showSearch(opener) {
      if (dialog.open) return;
      returnFocus = opener && opener !== document.body ? opener : open;
      renderResults();
      dialog.showModal();
      input.focus();
      input.select();
    }

    open.addEventListener('click', () => showSearch(open));
    input.addEventListener('input', renderResults);
    close.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (dialog.open || !returnFocus) return;
      const target = returnFocus;
      returnFocus = null;
      target.focus({ preventScroll: true });
      if (document.activeElement !== target) open.focus({ preventScroll: true });
    });
    browse.addEventListener('click', (event) => {
      if (!plainClick(event)) return;
      returnFocus = null;
      dialog.close();
      focusPanel(menu);
    });

    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.isComposing) {
        event.preventDefault();
        dialog.close();
        return;
      }
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const links = Array.from(results.querySelectorAll('a'));
      const current = links.indexOf(event.target);
      if (event.target === input && event.key === 'Enter' && links.length === 1) {
        event.preventDefault();
        links[0].click();
        return;
      }
      if (event.target !== input && current < 0) return;
      const down = event.key === 'ArrowDown' && links[current + 1];
      const up = event.key === 'ArrowUp' && current >= 0 && (links[current - 1] || input);
      const target = down || up;
      if (!target) return;
      event.preventDefault();
      target.focus();
    });

    results.addEventListener('click', (event) => {
      const link = event.target.closest('a');
      if (!link || !plainClick(event)) return;
      const sameDocument = link.pathname === location.pathname && link.search === location.search;
      if (sameDocument && link.hash) returnFocus = null;
      dialog.close();
      if (sameDocument && link.hash) focusLinkedHeading(link.hash);
    });

    window.addEventListener('keydown', (event) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey || event.shiftKey) return;
      const target = event.target;
      if (dialog.open || target.isContentEditable || target.closest?.('input, select, textarea')) return;
      const slash = event.key === '/' && !event.ctrlKey && !event.metaKey;
      const command = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey);
      if (!slash && !command) return;
      event.preventDefault();
      showSearch(document.activeElement);
    });
  }

  setupNavigation();
  setupCode();
  setupSearch();
})();
