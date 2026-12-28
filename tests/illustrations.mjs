// ILL-09. Run against the actual handbook, with the DOM supplied by the browser or jsdom.
export default async function verifyIllustrations(document) {
  // Part, module, FIG code, adjacent widgets (in module order), printed SVGs, paired views.
  const expected = [
    [1, "m1", "PK01", "", 4, 2],
    [1, "m2", "PK02", "", 4, 2],
    [2, "m5", "PK03", "filmcalc", 6, 0],
    [2, "m6", "PK04", "", 2, 1],
    [2, "m7", "PK05", "ean13", 6, 3],
    [3, "m10", "PK06", "palletcalc", 4, 2],
    [3, "m11", "PK07", "strapcalc", 2, 1],
    [3, "m12", "PK08", "stretchcalc", 6, 0],
    [3, "m13", "PK09", "", 0, 0],
    [3, "m15", "PK10", "", 1, 0]
  ];
  const win = document.defaultView;
  const all = (root, selector) => Array.from(root.querySelectorAll(selector));
  function check(ok, message) {
    if (!ok) throw new Error("ILL-09 · " + message);
  }
  // GA-06. Test CSS matching in jsdom and actual SVG rendering in browsers.
  const hasLayout = typeof win.SVGGraphicsElement?.prototype.getScreenCTM === "function";
  const defaults = {ln:1.2, ac:2.4, gd:2.2, wn:2.2, bd:2.2, cy:2.4, mg:2.4, bl:2.2, vi:2.2, lm:2.2, sL:1};
  function strokeRules() {
    const widths = Array.from(document.querySelector("style").sheet.cssRules)
      .filter(rule => rule.selectorText && rule.style.getPropertyValue("stroke-width"));
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("class", "fig");
    svg.style.cssText = "position:absolute;visibility:hidden;width:1px;height:1px";
    document.body.appendChild(svg);
    try {
      for (const [name, base] of Object.entries(defaults)) {
        for (const value of [null, 0, 1.75, 3]) {
          const node = document.createElementNS(ns, name === "sL" ? "rect" : "path");
          node.setAttribute("class", name);
          if (value !== null) node.setAttribute("stroke-width", String(value));
          svg.appendChild(node);
          // A presentation attribute must not be shadowed by a class rule.
          const rules = widths.filter(rule => node.matches(rule.selectorText));
          if (value === null) {
            check(rules.length === 1 && Number(rules[0].style.getPropertyValue("stroke-width")) === base,
              "GA-06 " + name + " default " + base);
          } else {
            check(!rules.length, "GA-06 " + name + " overrides " + value);
          }
          if (hasLayout) {
            const actual = win.getComputedStyle(node).strokeWidth;
            check(parseFloat(actual) === (value ?? base), "GA-06 " + name + " width " + actual);
          }
        }
      }
    } finally {
      svg.remove();
    }
  }
  function checkStrokes(root, label) {
    check(!root.querySelector("[sL], [sl]"), label + " bare sL attribute");
    if (!hasLayout) return;
    for (const node of all(root, "[stroke-width]")) {
      const actual = parseFloat(win.getComputedStyle(node).strokeWidth);
      const intended = Number(node.getAttribute("stroke-width"));
      check(Math.abs(actual - intended) < .001, label + " stroke " + actual + " vs " + intended);
    }
    for (const node of all(root, ".sL, rect[stroke]:not([stroke='none'])")) {
      const style = win.getComputedStyle(node);
      check(style.stroke !== "none" && parseFloat(style.strokeWidth) > 0, label + " missing outline");
    }
  }
  strokeRules();

  const show = async part => {
    document.querySelector('[data-part-btn="' + part + '"]').click();
    await new Promise(resolve => win.setTimeout(resolve, 100));
  };
  function checkIds(stage) {
    const ids = new Set();
    for (const node of all(document, "[id]")) {
      check(!ids.has(node.id), stage + " duplicate id " + node.id);
      ids.add(node.id);
    }
    for (const node of all(document, ".iFrame [fill], .iFrame [stroke], .iFrame [clip-path], .iFrame [aria-describedby], .iFrame [aria-labelledby]")) {
      for (const name of ["fill", "stroke", "clip-path", "aria-describedby", "aria-labelledby"]) {
        const raw = node.getAttribute(name);
        if (!raw) continue;
        const ref = /^url\(#([^)]+)\)$/.exec(raw);
        const refs = ref ? [ref[1]] : name.startsWith("aria-") ? raw.split(/\s+/) : [];
        for (const id of refs) check(ids.has(id), stage + " unresolved " + name + " " + id);
      }
    }
  }
  const printEvent = name => win.dispatchEvent(new win.Event(name));
  function paper(root, rows) {
    check(all(root, ".iFrame").length === rows.length, "print coverage");
    for (const [, , code, , count, views] of rows) {
      const frame = root.querySelector('[data-ill="' + code + '"]');
      check(frame && all(frame, ".iPrint svg.ill").length === count, code + " printed SVG count");
      if (!count) check(frame.querySelector(".iArt svg") && !frame.classList.contains("has-print"), code + " static SVG");
      const pairs = all(frame, ".iPrint .iPair");
      check(pairs.length === views, code + " print views");
      if (views) {
        const title = pairs[0].querySelector(".iPrintTitle");
        const caption = pairs[views - 1].querySelector(".iPrintCaption");
        check(title && title.textContent === frame.querySelector(".iBar strong").textContent, code + " first view");
        check(caption && caption.textContent === frame.querySelector(".figcap").textContent, code + " last view");
        check(pairs.every(pair => all(pair, "svg.ill").length >= 2), code + " incomplete pair");
      }
    }
  }
  // GA-03. HTML data is available independently of SVG text and zoom.
  const units = {"PK06": "мм", "PK08": "мм"};
  function readData(frame, code) {
    const data = frame.querySelector(".iData");
    if (!(code in units)) return;
    check(data?.querySelector("summary") && data.querySelector("dd"), code + " data panel");
    const text = data.querySelector("dl").textContent;
    check(!/undefined|NaN|Infinity/.test(text), code + " invalid data");
    check(text.includes(units[code]) || /Проверьте ввод M/.test(text), code + " missing unit");
    check(all(data, "dt").length === all(data, "dd").length, code + " unpaired rows");
  }

  const destinations = new Set();
  const links = new Set();
  for (let part = 1; part <= 4; part++) {
    await show(part);
    const main = document.querySelector("#main");
    for (const svg of all(main, "svg.fig")) checkStrokes(svg, svg.parentNode.id);
    const rows = expected.filter(row => row[0] === part);
    const frames = all(main, ".iFrame");
    check(frames.length === rows.length, "part " + part + " count");
    destinations.add(String(part) + "|");
    for (const el of all(main, "[id]")) destinations.add(part + "|" + el.id);
    for (const link of all(document, "main [data-go], #main [data-go], aside [data-go]")) {
      const to = link.dataset.go;
      links.add(to);
      if (link.hasAttribute("href")) check(link.getAttribute("href") === "#p" + to.replace(/\|$/, "").replace("|", "-"), to + " href");
    }
    rows.forEach(([, module, code, neighbours], i) => {
      const frame = frames[i];
      const parent = frame.closest(".module");
      check(frame.dataset.ill === code && Number(frame.dataset.fig) === Number(code.slice(2)), code + " numbering");
      check(parent.id === module && frame.getAttribute("aria-label") && frame.querySelector(".iView[aria-label] .iArt svg"), code + " module or description");
      const widgets = all(parent, "[data-widget]");
      check(widgets.map(w => w.dataset.widget).join(" ") === neighbours, code + " neighbours");
      for (const w of widgets) check(w.querySelector(".w-body")?.children.length, code + " empty " + w.dataset.widget);
      checkStrokes(frame.querySelector(".iArt"), code);
      readData(frame, code);
      const panel = frame.querySelector(".iData");
      if (panel) panel.open = true;
      for (const button of all(frame, "button[data-cut], button[data-event], button[data-phase]")) {
        button.click();
        checkStrokes(frame.querySelector(".iArt"), code);
        readData(frame, code);
        check(!panel || (panel.open && panel.isConnected), code + " collapsed data panel");
        check(button.getAttribute("aria-pressed") === "true" && frame.querySelector(".iArt svg"), code + " state " + button.textContent);
      }
      frame.querySelector('[data-scale="1"]').click();
      frame.querySelector('[data-scale="0"]').click();
      if (panel) panel.open = false;
    });
    checkIds("part " + part);
    printEvent("beforeprint");
    try {
      checkIds("print " + part);
      paper(main, rows);
    } finally {
      printEvent("afterprint");
    }
    check(!main.querySelector(".has-print, .iPrint svg"), "cleanup in part " + part);
  }
  for (const to of links) check(destinations.has(to), "broken route " + to);
  // Print without a live calculator, with invalid input, after a change, and from another part.
  const cases = [[3, "PK06", "plGap", 10, "gap", 10]];
  const print = win.print;
  function book(code, valid) {
    let called = false;
    win.print = () => { called = true; };
    document.querySelector("#printAllBtn").click();
    const host = document.querySelector("#printAllHost");
    try {
      check(called, "print-all command");
      printEvent("beforeprint");
      checkIds("book");
      paper(host, expected);
      for (const a of all(host, "a[href^='#p']")) {
        const hash = a.getAttribute("href");
        check(hash.startsWith("#print-p") && host.querySelector(hash), "book link " + hash);
      }
      check(!host.querySelector(".widget .w-body:empty"), "uninitialised widget in book");
      if (code) {
        const copy = host.querySelector('[data-ill="' + code + '"]');
        check(Boolean(copy.cutModel) === valid, code + " model validity");
        check(copy.querySelector(".iPrint").textContent.includes("Проверьте ввод") === !valid, code + " print warning");
        return copy.cutModel;
      }
    } finally {
      printEvent("afterprint");
      check(!host.childElementCount && !document.body.classList.contains("print-all"), "book cleanup");
    }
  }
  try {
    book();
    for (const [part, code, field, value, key, result] of cases) {
      await show(part);
      // Navigation replaces the form DOM, so always use the current control.
      const control = () => document.getElementById(field);
      const input = v => {
        const el = control();
        el.value = v;
        el.dispatchEvent(new win.Event("input", { bubbles: true }));
      };
      input(value);
      const active = book(code, true);
      check(active[key] === result && control().value === String(value), code + " changed input");
      input("");
      book(code, false);
      check(control().value === "", code + " unexpected form reset");
      await show(4);
      check(!control(), code + " calculator is still mounted");
      book(code, false); // Must warn even when the calculator is not mounted.
      await show(part);
      check(control().value === "", code + " cleared input was replaced on return");
      input(0); // An explicit zero gap is valid; an empty field is not.
      await show(4);
      check(book(code, true)[key] === 0, code + " offscreen explicit zero");
      await show(part);
      check(control().value === "0", code + " explicit zero was not preserved");
      input(value);
      await show(4);
      check(JSON.stringify(book(code, true)) === JSON.stringify(active), code + " restored offscreen snapshot");
    }
  } finally {
    win.print = print;
  }
  return expected.length;
}
