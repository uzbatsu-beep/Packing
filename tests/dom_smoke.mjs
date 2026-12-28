import verifyIllustrations from "./illustrations.mjs";
// DOM smoke test (dev-only, requires jsdom: npm install). Run: node tests/dom_smoke.mjs
// Not part of the runtime; the single-file app itself has no dependencies beyond Google Fonts.
import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", e => errors.push("jsdomError: " + (e.detail?.stack || e.message)));
vc.on("error", m => errors.push("console.error: " + m));

const htmlPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "Packing.html");
const html = fs.readFileSync(htmlPath, "utf8");
const dom = new JSDOM(html, {
  url: "https://example.test/packing",
  runScripts: "dangerously",
  pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(window) {
    window.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe() {} unobserve() {} disconnect() {} };
    window.scrollTo = () => {};
    window.HTMLElement.prototype.scrollIntoView = function () {};
    window.matchMedia = q => ({ matches: q === "(max-width:1100px)", media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    window.requestAnimationFrame = cb => setTimeout(cb, 0);
  }
});
const { window } = dom;
const { document } = window;
await new Promise(r => setTimeout(r, 300));

let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; console.log("ok:", name); } else { fail++; console.log("FAIL:", name, extra); } };
const setv = (sel, v) => { const el = document.querySelector(sel); if (el) { el.value = v; el.dispatchEvent(new window.Event("input", { bubbles: true })); } return !!el; };
const goPart = async pid => {
  const btn = document.querySelector(`[data-part-btn="${pid}"]`);
  t(`tab ${pid} exists`, !!btn);
  if (btn) btn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 150));
};

t("part1 rendered", document.querySelectorAll(".module").length >= 6, String(document.querySelectorAll(".module").length));
t("part1 title", document.body.textContent.includes("Упаковка радиаторов: семь операций"));
t("vendor Meccanica Moderna named", document.querySelector("#main").textContent.includes("Meccanica Moderna"));
t("part1 has clickable xref to R4", !!document.querySelector('#main a[href="#p4-ref-sources"]'));

// part 2 widgets: filmcalc + ean13 + linkTerms integrity
await goPart(2);
{
  const p2LeadHtml = document.querySelector(".cover .lead")?.innerHTML || "";
  t("linkTerms no corrupted data-term on part2", !p2LeadHtml.includes('data-term="<a') && document.querySelectorAll(".cover .lead a.gloss-link").length >= 3, p2LeadHtml);
}
t("filmcalc width 693", (document.querySelector("#fcW")?.textContent || "").includes("693"), document.querySelector("#fcW")?.textContent);
t("filmcalc mass 0,069", (document.querySelector("#fcM")?.textContent || "").includes("0,069"), document.querySelector("#fcM")?.textContent);
t("filmcalc dwell 15", (document.querySelector("#fcDwell")?.textContent || "").includes("15"), document.querySelector("#fcDwell")?.textContent);
t("filmcalc roll yield present", (document.querySelector("#fcRoll")?.textContent || "").includes("363"), document.querySelector("#fcRoll")?.textContent);
{
  const op4 = document.querySelector('[data-fop="4"]');
  op4.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("filmcalc op4 mode adds segments (735 mm)", (document.querySelector("#fcW")?.textContent || "").includes("735"), document.querySelector("#fcW")?.textContent);
  document.querySelector('[data-fop="1"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}
setv("#fcA", "10");
t("filmcalc small allowance warning", (document.querySelector("#fcVerdict")?.textContent || "").includes("припуск мал"), document.querySelector("#fcVerdict")?.textContent);
setv("#fcA", "70"); setv("#fcL", "");
await new Promise(r => setTimeout(r, 320));
t("WS empty input does not persist null", (() => { try { const ws = JSON.parse(window.localStorage.getItem("pk-ws-v1") || "{}"); return !("fcL" in ws); } catch { return false; } })());
setv("#fcL", "860");
await new Promise(r => setTimeout(r, 320));
t("WS persist debounce writes pk-ws-v1", (() => { try { return JSON.parse(window.localStorage.getItem("pk-ws-v1") || "{}").fcL === 860; } catch { return false; } })());
setv("#fcL", "760");
t("ean13 sum 117 / check 3", (document.querySelector("#eaSum")?.textContent || "").includes("117") && (document.querySelector("#eaCheck")?.textContent || "").includes("3"), document.querySelector("#eaSum")?.textContent + "/" + document.querySelector("#eaCheck")?.textContent);
t("ean13 full code", (document.querySelector("#eaFull")?.textContent || "").includes("4601234567893"), document.querySelector("#eaFull")?.textContent);
setv("#eaCode", "4601234567893");
t("ean13 validates full 13-digit valid code", (document.querySelector("#eaB")?.textContent || "").includes("код верен"), document.querySelector("#eaB")?.textContent);
setv("#eaCode", "4601234567894");
t("ean13 flags wrong 13th digit", (document.querySelector("#eaB")?.textContent || "").includes("ошибка контрольной цифры"), document.querySelector("#eaB")?.textContent);
setv("#eaCode", "46012");
t("ean13 rejects short code", (document.querySelector("#eaB")?.textContent || "").includes("12 цифр"), document.querySelector("#eaB")?.textContent);
setv("#eaCode", "460123456789");
t("ean13 renders live SVG barcode", !!document.querySelector("#eaBarWrap svg"));
{
  document.querySelector('[data-eatab="dm"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("ean13 DataMatrix label renders literal <GS>", (document.querySelector('label[for="dmInput"]')?.textContent || "").includes("<GS>"), document.querySelector('label[for="dmInput"]')?.textContent);
  t("ean13 DataMatrix parses GTIN-14 and AI 93 default", (document.querySelector("#dmGtin")?.textContent || "").includes("04601234567893") && (document.querySelector("#dmB")?.textContent || "").includes("корректна") && (document.querySelector("#dmB")?.textContent || "").includes("AI 93"), document.querySelector("#dmB")?.textContent);
  document.querySelector('[data-dmpre="9192"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("ean13 DataMatrix preset 91/92 parses 4+44 crypto", (document.querySelector("#dmB")?.textContent || "").includes("AI 91/92 (4+44 зн.)"), document.querySelector("#dmB")?.textContent);
  document.querySelector('[data-dmpre="93"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  setv("#dmInput", "0104601234567893215A1B2C3D91EE06");
  t("ean13 DataMatrix flags missing GS separator", (document.querySelector("#dmB")?.textContent || "").includes("нет разделителя GS"), document.querySelector("#dmB")?.textContent);
  document.querySelector('[data-eatab="sscc"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("ean13 SSCC-18 computes check digit 2", (document.querySelector("#ssFull")?.textContent || "").includes("046012345000000012"), document.querySelector("#ssFull")?.textContent);
  document.querySelector('[data-eatab="ean"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

// part 3 widgets: pallet, strap, stretch, defects, diagwiz
await goPart(3);
t("palletcalc layer 2 / total 18", (document.querySelector("#plLayer")?.textContent || "").includes("2") && (document.querySelector("#plTotal")?.textContent || "").includes("18"), document.querySelector("#plLayer")?.textContent + "/" + document.querySelector("#plTotal")?.textContent);
t("palletcalc height 1224 / gross 277", (document.querySelector("#plHeight")?.textContent || "").includes("1224") && (document.querySelector("#plGross")?.textContent || "").includes("277"), document.querySelector("#plHeight")?.textContent + "/" + document.querySelector("#plGross")?.textContent);
t("palletcalc renders live SVG preview", !!document.querySelector("#plSvg svg"));
// PK-M10-PRODUCT: keep the computed layer and all top-view geometry in frame.
{
  const cases = [
    [2, "1200x1000|1500", 2],
    [2, "1200x800|1500", 1],
    [1, "1200x1000|1500", 2],
    [1, "1200x800|1500", 2]
  ];
  for (const [preset, pallet, count] of cases) {
    document.querySelector(`[data-ppre="${preset}"]`).click();
    setv("#plPallet", pallet);
    const svg = document.querySelector("#plSvg svg");
    const [x,y,w,h] = svg.getAttribute("viewBox").split(/\s+/).map(Number);
    const rects = [...svg.querySelectorAll("rect")].slice(0, count+1);
    const inside = rects.every(r =>
      +r.getAttribute("x") >= x+1 && +r.getAttribute("y") >= y+1 &&
      +r.getAttribute("x")+ +r.getAttribute("width") <= x+w-1 &&
      +r.getAttribute("y")+ +r.getAttribute("height") <= y+h-1);
    t(`pallet ${preset} / ${pallet}: ${count} products and frame fit`,
      parseInt(document.querySelector("#plLayer").textContent,10) === count &&
      svg.querySelectorAll("rect.fS").length === count && inside &&
      document.querySelector("#plVerdict").textContent.includes("без свеса"));
  }
  document.querySelector('[data-ppre="0"]').click();
  setv("#plPallet","1200x800|1500");
}

setv("#plLayers", "9.5");
t("palletcalc fractional layers keeps consistent height", (document.querySelector("#plHeight")?.textContent || "").includes("1224"), document.querySelector("#plHeight")?.textContent);
setv("#plLayers", "9");
setv("#plL", "");
t("palletcalc invalid input clears outputs", (document.querySelector("#plGross")?.textContent || "").includes("—"), document.querySelector("#plGross")?.textContent);
setv("#plL", "1300");
t("palletcalc oversize does not fit", (document.querySelector("#plLayer")?.textContent || "").includes("0") && (document.querySelector("#plVerdict")?.textContent || "").includes("не укладывается"), document.querySelector("#plVerdict")?.textContent);
setv("#plL", "780");
{
  const sel = document.querySelector("#plPallet");
  sel.value = "1200x800|1250"; sel.dispatchEvent(new window.Event("change", { bubbles: true }));
  setv("#plM", "80");
  t("palletcalc GOST 33757 pallet flags >1250 kg load", (document.querySelector("#plVerdict")?.textContent || "").includes(">1250 кг"), document.querySelector("#plVerdict")?.textContent);
  sel.value = "1200x800|1500"; sel.dispatchEvent(new window.Event("change", { bubbles: true }));
  t("palletcalc EPAL 1500 kg accepts 1465 kg load", (document.querySelector("#plVerdict")?.textContent || "").includes("без свеса"), document.querySelector("#plVerdict")?.textContent);
  setv("#plM", "14");
}
t("strapcalc 139 MPa / 53 %", (document.querySelector("#stStress")?.textContent || "").includes("139") && (document.querySelector("#stUtil")?.textContent || "").includes("53"), document.querySelector("#stStress")?.textContent + "/" + document.querySelector("#stUtil")?.textContent);
t("strapcalc weld load 67 % at 80 % eff", (document.querySelector("#stWeld")?.textContent || "").includes("67"), document.querySelector("#stWeld")?.textContent);
setv("#stF", "3000");
t("strapcalc overstress bad and non-negative margin", (document.querySelector("#stB")?.textContent || "").includes("выше прочности") && !(document.querySelector("#stMargin")?.textContent || "").includes("-"), document.querySelector("#stB")?.textContent + "/" + document.querySelector("#stMargin")?.textContent);
setv("#stF", "1000");
t("stretchcalc turns 4,8 / roll 9,6", (document.querySelector("#srTurns")?.textContent || "").includes("4,8") && (document.querySelector("#srRollLen")?.textContent || "").includes("9,6"), document.querySelector("#srTurns")?.textContent + "/" + document.querySelector("#srRollLen")?.textContent);
t("stretchcalc mass 88", (document.querySelector("#srMass")?.textContent || "").includes("88"), document.querySelector("#srMass")?.textContent);
setv("#srK", "1");
t("stretchcalc no pre-stretch doubles roll length", (document.querySelector("#srRollLen")?.textContent || "").includes("19,2"), document.querySelector("#srRollLen")?.textContent);
setv("#srK", "2");
{
  document.querySelector('[data-srp="cyklop"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("stretchcalc Cyklop multi-zone profile (14,6 turns)", (document.querySelector("#srTurns")?.textContent || "").includes("14,6"), document.querySelector("#srTurns")?.textContent);
  document.querySelector('[data-srp="base"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}
t("defects count 22", (document.querySelector("#dCount")?.textContent || "").includes("22"), document.querySelector("#dCount")?.textContent);
{
  const inp = document.querySelector('[data-widget="defects"] .dsearch');
  inp.value = "пленка"; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("defects search normalizes ё/е (пленка)", !(document.querySelector("#dCount")?.textContent || "").includes("Показано 0"), document.querySelector("#dCount")?.textContent);
  inp.value = "термотрансфер"; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("defects search finds thermal-label blackening card", (document.querySelector("#dCount")?.textContent || "").includes("Показано 1"), document.querySelector("#dCount")?.textContent);
  inp.value = "верификацию"; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("defects search narrows to verification card", (document.querySelector("#dCount")?.textContent || "").includes("Показано 1"), document.querySelector("#dCount")?.textContent);
  inp.value = ""; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
}
{
  const tabsEl = document.querySelector("#dwSigns");
  const tabs = [...tabsEl.querySelectorAll(".tab")];
  tabs[0].focus();
  tabsEl.dispatchEvent(new window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
  t("diagwiz ArrowRight moves focus without skipping Step 1", (document.querySelector("#dwRes")?.textContent || "") === "", document.querySelector("#dwRes")?.textContent);
  const g = tabs.find(b => b.textContent.includes("Плёнка и шов"));
  t("diagwiz step1 group", !!g, tabs.map(b => b.textContent).join("|"));
  g.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  const opt = [...document.querySelectorAll("#dwSigns .tab")].find(b => b.textContent.includes("Лежит свободно"));
  t("diagwiz step2 option", !!opt);
  opt.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await new Promise(r => setTimeout(r, 50));
  t("diagwiz result is wrinkled film", (document.querySelector("#dwRes")?.textContent || "").includes("Морщинистая"), document.querySelector("#dwRes")?.textContent);
  t("diagwiz result keeps back button", !!document.querySelector("#dwBack"));
  const showBtn = document.querySelector("#dwShow");
  if (showBtn) showBtn.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("diagwiz jump filters catalog to 1", (document.querySelector("#dCount")?.textContent || "").includes("Показано 1"), document.querySelector("#dCount")?.textContent);
}

// part 4: checklist, linecalc, monitor, glossary
await goPart(4);
{
  const boxes = [...document.querySelectorAll("input[data-ck]")];
  t("checklist has 15 items", boxes.length === 15, String(boxes.length));
  t("checklist checkboxes not display:none", window.getComputedStyle(boxes[0]).display !== "none", window.getComputedStyle(boxes[0]).display);
  boxes.forEach(b => { b.checked = true; b.dispatchEvent(new window.Event("change", { bubbles: true })); });
  t("checklist done message", (document.querySelector("#ckDone")?.textContent || "").includes("Переналадка подтверждена"), document.querySelector("#ckDone")?.textContent);
  t("checklist persisted pk-check", (() => { try { return JSON.parse(window.localStorage.getItem("pk-check") || "[]").length === 15; } catch { return false; } })());
  document.querySelector("#ckProtoBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("checklist generates shift protocol", !document.querySelector("#ckProto").hidden && document.querySelector("#ckProto").value.includes("15/15"));
  document.querySelector("#ckReset").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("checklist reset", [...document.querySelectorAll("input[data-ck]")].every(b => !b.checked));
}
t("linecalc bottleneck palletising 24 s", (document.querySelector("#lnBottle")?.textContent || "").includes("24") && (document.querySelector("#lnWhere")?.textContent || "").includes("паллетизирование"), document.querySelector("#lnWhere")?.textContent + "/" + document.querySelector("#lnBottle")?.textContent);
t("linecalc output 1080 / 60 pallets", (document.querySelector("#lnOut")?.textContent || "").includes("1080") && (document.querySelector("#lnPal")?.textContent || "").includes("60"), document.querySelector("#lnOut")?.textContent + "/" + document.querySelector("#lnPal")?.textContent);
t("linecalc renders 7 Yamazumi bars & balance", document.querySelectorAll("#lnYama .yama-row").length === 7 && (document.querySelector("#lnBal")?.textContent || "").includes("60"), document.querySelector("#lnBal")?.textContent);
setv("#ln6", "24");
t("linecalc shows tied bottlenecks", (document.querySelector("#lnWhere")?.textContent || "").includes("+"), document.querySelector("#lnWhere")?.textContent);
setv("#ln6", "20");
setv("#ln5", "10");
t("linecalc bottleneck moves to stretch", (document.querySelector("#lnBottle")?.textContent || "").includes("20") && (document.querySelector("#lnWhere")?.textContent || "").includes("лента"), document.querySelector("#lnWhere")?.textContent);
setv("#ln5", "24");
t("monitor default zone OK", (document.querySelector("#mnZone")?.textContent || "").includes("НОРМА"), document.querySelector("#mnZone")?.textContent);
setv("#mnRange", "30");
t("monitor tunnel stop", (document.querySelector("#mnZone")?.textContent || "").includes("ОСТАНОВКА"), document.querySelector("#mnZone")?.textContent);
{
  const tab = document.querySelector('[data-m="codebad"]');
  tab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("monitor codebad nominal aligned at 0%", (document.querySelector("#mnNom .znom")?.style.left || "") === "0%", document.querySelector("#mnNom .znom")?.style.left);
  setv("#mnRange", "5");
  t("monitor codebad stop", (document.querySelector("#mnZone")?.textContent || "").includes("ОСТАНОВКА"), document.querySelector("#mnZone")?.textContent);
  const gtab = document.querySelector('[data-m="gross"]');
  gtab.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  setv("#mnRange", "263");
  t("monitor gross stop on -1 radiator", (document.querySelector("#mnZone")?.textContent || "").includes("ОСТАНОВКА"), document.querySelector("#mnZone")?.textContent);
  document.querySelector("#mnNomBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("monitor reset to nominal restores OK", (document.querySelector("#mnZone")?.textContent || "").includes("НОРМА") && document.querySelector("#mnNum").value === "277", document.querySelector("#mnNum").value);
}
{
  const gl = document.querySelector("#glQ");
  t("glossary input present", !!gl);
  if (gl) { gl.value = "пленка"; gl.dispatchEvent(new window.Event("input", { bubbles: true })); }
  t("glossary search normalizes ё/е (пленка)", !(document.querySelector("#glCnt")?.textContent || "").includes("Терминов: 0"), document.querySelector("#glCnt")?.textContent);
  if (gl) { gl.value = "shrink tunnel"; gl.dispatchEvent(new window.Event("input", { bubbles: true })); }
  t("glossary EN search finds tunnel term", (document.querySelector("#glCnt")?.textContent || "").includes("из 55") && document.querySelector("#main").textContent.includes("shrink tunnel"), document.querySelector("#glCnt")?.textContent);
  if (gl) { gl.value = "containment force"; gl.dispatchEvent(new window.Event("input", { bubbles: true })); }
  t("glossary EN search finds containment force", (document.querySelector("#glCnt")?.textContent || "").includes("Терминов: 1 из 55"), document.querySelector("#glCnt")?.textContent);
  // same-part gloss-link updates #glQ immediately
  const sameLink = document.querySelector("#main a.gloss-link");
  t("part4 has gloss-link", !!sameLink);
  if (sameLink) {
    sameLink.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    t("same-part gloss-link updates #glQ", document.querySelector("#glQ")?.value === sameLink.dataset.term, document.querySelector("#glQ")?.value);
  }
}

// switch all parts, no NaN, a11y probes, duplicate ids
for (const pid of [1, 2, 3, 4, 1]) {
  await goPart(pid);
  t(`part ${pid} no NaN`, !document.querySelector("#main").innerHTML.includes(">NaN<"));
  const ids = [...document.querySelectorAll("#main [id]")].map(e => e.id);
  const dups = ids.filter((x, i) => ids.indexOf(x) !== i);
  t(`part ${pid} no duplicate ids in main`, dups.length === 0, dups.slice(0, 5).join(","));
  const unlabeled = [...document.querySelectorAll("#main input, #main select")].filter(inp => {
    if (inp.getAttribute("aria-label")) return false;
    if (inp.closest("label")) return false;
    if (inp.id && document.querySelector(`label[for="${inp.id}"]`)) return false;
    return true;
  });
  t(`part ${pid} all controls labeled`, unlabeled.length === 0, unlabeled.map(i => i.id || i.className).join(","));
}

// global search modal (including RU layout Ctrl+K and ё/е normalization)
{
  document.dispatchEvent(new window.KeyboardEvent("keydown", { ctrlKey: true, key: "л", code: "KeyK", bubbles: true }));
  t("Ctrl+K works on RU keyboard layout", !document.querySelector("#searchModal").hidden);
  const inp = document.querySelector("#smInput");
  inp.value = "пленка"; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("global search normalizes ё/е (пленка)", (document.querySelector("#smResults")?.textContent || "").includes("Термоусаживаемая плёнка"), document.querySelector("#smResults")?.textContent);
  inp.value = "Честный"; inp.dispatchEvent(new window.Event("input", { bubbles: true }));
  t("global search finds marking term", (document.querySelector("#smResults")?.textContent || "").includes("Честный"), document.querySelector("#smResults")?.textContent);
  document.querySelector("#smCloseBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
}

// interactive quiz modal
{
  document.querySelector("#quizBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("quiz modal opens", !document.querySelector("#quizModal").hidden);
  document.querySelector('[data-qz-start="4"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("quiz starts part 4 questions", (document.querySelector("#qzMeta")?.textContent || "").includes("Вопрос 1 из 6"), document.querySelector("#qzMeta")?.textContent);
  document.querySelector("#qzReveal").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("quiz reveals reference answer", !!document.querySelector("#qzOkBtn"));
  document.querySelector("#qzOkBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  t("quiz advances to question 2", (document.querySelector("#qzMeta")?.textContent || "").includes("Вопрос 2 из 6"), document.querySelector("#qzMeta")?.textContent);
  document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  t("quiz modal closes on Escape", document.querySelector("#quizModal").hidden);
}

// beforeprint opens answers, printAllBtn builds 4 parts, and afterprint restores
await goPart(2);
window.print = () => {};
document.querySelector("#printAllBtn").dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
t("printAllBtn builds all 4 parts in host", document.querySelectorAll("#printAllHost .print-part").length === 4 && document.body.classList.contains("print-all"));
window.dispatchEvent(new window.Event("beforeprint"));
const hints = [...document.querySelectorAll("#main details.hint")];
t("beforeprint opens all hints", hints.length > 0 && hints.every(d => d.open), String(hints.length));
window.dispatchEvent(new window.Event("afterprint"));
t("afterprint restores closed hints & clears print host", hints.every(d => !d.open) && document.querySelector("#printAllHost").innerHTML === "" && !document.body.classList.contains("print-all"));

// ILL-05.2. Навигация, остановка таймера и печать не сбрасывают выбранный кадр.
for (const [part,figs] of [[2,[3]],[3,[8]]]) {
  await goPart(part);
  for (const n of figs) {
    const frame = document.querySelector('#main .iProcess[data-fig="' + n + '"]');
    const btn = name => frame.querySelector('[data-scene="' + name + '"]');
    const steps = frame.querySelectorAll("[data-event]");
    const at = i => +frame.dataset.index === i && steps[i].getAttribute("aria-pressed") === "true";
    t("FIG " + n + " · старт вручную", at(0) && btn("back").getAttribute("aria-disabled") === "true");
    btn("forward").focus();
    btn("forward").click();
    t("FIG " + n + " · шаг и фокус", at(1) && document.activeElement === btn("forward"));
    if (n === 3) {
      steps[3].click();
      t("PK03 · шов остаётся на пакете", frame.querySelectorAll(".iArt [data-mark]").length === 2);
    }
    steps[steps.length-1].click();
    t("FIG " + n + " · конец", at(steps.length-1) && btn("forward").getAttribute("aria-disabled") === "true");
    btn("play").click();
    t("FIG " + n + " · повтор", at(0) && btn("play").textContent.includes("Пауза"));
    btn("play").click();
    steps[2].click();
    btn("back").click();
    t("FIG " + n + " · шаг назад", at(1) && btn("play").textContent.includes("Пуск"));
    btn("restart").click();
    t("FIG " + n + " · сброс", at(0));
    steps[2].click();
    btn("play").click();
    window.dispatchEvent(new window.Event("beforeprint"));
    t("FIG " + n + " · печатные кадры", frame.querySelectorAll(".iPrint .iSheet").length === 6 &&
      !!frame.querySelector(".iPrint table") && btn("play").textContent.includes("Пуск"));
    window.dispatchEvent(new window.Event("afterprint"));
    t("FIG " + n + " · возврат", at(2) && !frame.querySelector(".iPrint svg"));
  }
}
await goPart(2);
t("ILL-05.2 · возврат в модуль", document.querySelector("#main .iProcess").dataset.index === "2");

{
// ILL-06. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [2], "2": [4], "3": [7]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iCut[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-06 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-06 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-06 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iCut[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-06 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

{
// ILL-08. Выбор сохраняется после печати и перехода в другую часть.
  const cutsByPart={"1": [1], "2": [5], "3": [6]};
  const cutPart=async id=>{
    document.querySelector(`[data-part-btn="${id}"]`).click();
    await new Promise(resolve=>setTimeout(resolve,150));
  };
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const f=document.querySelector(`#main .iGraph[data-fig="${n}"]`);
      const buttons=[...f.querySelectorAll('[data-cut]')];
      const count=Math.max(1,buttons.length);
      for(const b of buttons){
        b.focus();
        b.click();
        t('ILL-08 · выбор '+n+' · '+b.textContent,document.activeElement===b &&
          b.getAttribute('aria-pressed')==='true' && f.querySelector('.iSummary strong').textContent===b.textContent);
      }
      window.dispatchEvent(new window.Event("beforeprint"));
      t('ILL-08 · печать '+n,f.querySelectorAll('.iPrint .iPair').length===count);
      window.dispatchEvent(new window.Event("afterprint"));
      t('ILL-08 · возврат '+n,!f.querySelector('.iPrint svg') &&
        (!buttons.length || buttons[count-1].getAttribute('aria-pressed')==='true'));
    }
  }
  for(const [part,numbers] of Object.entries(cutsByPart)){
    await cutPart(part);
    for(const n of numbers){
      const options=document.querySelectorAll(`#main .iGraph[data-fig="${n}"] [data-cut]`);
      if(options.length)t('ILL-08 · выбор после перехода '+n,options[options.length-1].getAttribute('aria-pressed')==='true');
    }
  }
}

{
  document.querySelector('[data-part-btn="3"]').click();
  await new Promise(resolve=>setTimeout(resolve,150));
  const f=document.querySelector('[data-ill="PK06"]');
  f.querySelector('[data-cut="1"]').click();
  setv('#plL','780');setv('#plB','580');setv('#plLayers','9');setv('#plM','14');
  for(const gap of ['0','10','','0']){
    setv('#plGap',gap);
    const values=f.querySelector('.iData dl').textContent;
    t('GA-03 · PK06 · зазор '+gap,gap ? values.includes('Зазор'+gap+' мм') : values.includes('Нет раскладки')&&!values.includes(' мм'));
    t('PK06 · зазор '+gap,gap ? f.cutModel.x===20-Number(gap)/2 && f.cutModel.y===10 : !f.cutModel && f.querySelector('.iArt').textContent.includes('Нет раскладки'));
  }
}

t("ILL-09 · modules, links, widgets and print", await verifyIllustrations(document) === 10);

// GA-01/02/08. The media query above emulates the collapsible table of contents.
{
  const find = selector => document.querySelector(selector);
  const toc = find("#tocBtn"), sidebar = find("#sidebar");
  const key = (element, value) => element.dispatchEvent(new window.KeyboardEvent("keydown", {
    key: value, bubbles: true, cancelable: true
  }));
  const tabs = Array.from(document.querySelectorAll("#partTabs [data-part-btn]"));
  const folded = () => !document.body.classList.contains("toc-open") &&
    sidebar.hasAttribute("inert") && toc.getAttribute("aria-expanded") === "false";
  t("GA-08 · named disclosure", folded() && toc.getAttribute("aria-label")?.includes("Оглавление") &&
    toc.getAttribute("aria-controls") === sidebar.id);
  tabs[0].focus();
  for (const [code, index] of [["ArrowLeft", 3], ["ArrowRight", 0], ["End", 3], ["Home", 0]]) {
    key(document.activeElement, code);
    t("GA-01 · " + code, document.activeElement === tabs[index]);
  }
  for (const [index, tab] of tabs.entries()) {
    tab.focus();
    tab.click();
    t("GA-01 · part " + (index + 1), document.activeElement === tab &&
      tab.matches('.on[aria-current="page"]') && document.querySelectorAll("#partTabs [aria-current]").length === 1);
  }
  for (const action of ["Escape", "scrim", "toggle", "link"]) {
    toc.focus();
    toc.click();
    t("GA-08 · open before " + action, !sidebar.hasAttribute("inert") &&
      toc.getAttribute("aria-expanded") === "true" && sidebar.contains(document.activeElement));
    if (action === "Escape") key(document.activeElement, "Escape");
    if (action === "scrim") find("#scrim").click();
    if (action === "toggle") toc.click();
    if (action === "link") {
      const link = find('#sideNav a[data-go*="|m"]');
      link.click();
      t("GA-02 · module address", window.location.hash === link.getAttribute("href"));
    }
    t("GA-08 · " + action + " closes and restores focus", folded() && document.activeElement === toc);
  }
}

t("console clean", errors.length === 0, errors.join(" | "));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
