import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = fs.readFileSync(path.join(root, "Packing.html"), "utf8");
let pass = 0, fail = 0;
const t = (name, cond, extra = "") => { if (cond) { pass++; } else { fail++; console.log("FAIL:", name, extra); } };

const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const main = scripts[scripts.length - 1];

// 1. syntax of both scripts
try { new vm.Script(main); pass++; } catch (e) { fail++; console.log("FAIL main syntax:", e.message); }
try { new vm.Script(scripts[0]); pass++; } catch (e) { fail++; console.log("FAIL early syntax:", e.message); }

// 2. evaluate data segment (helpers -> before widget state)
const cut = main.indexOf("/* ---------- widget state ---------- */");
t("data segment found", cut > 0);
const dataCode = main.slice(main.indexOf('"use strict";'), cut) +
  "\n;globalThis.__x={PARTS,FIGS,CONTROL,DEFECTS,DGROUPS,GLOSSARY,GLOSSARY_EN,MONITOR,CHECKLIST};";
let X = null;
try { const ctx = {}; vm.runInNewContext(dataCode, ctx); X = ctx.__x; pass++; }
catch (e) { fail++; console.log("FAIL data eval:", e.message); }

if (X) {
  const { PARTS, FIGS, CONTROL, DEFECTS, DGROUPS, GLOSSARY, GLOSSARY_EN, MONITOR, CHECKLIST } = X;
  t("4 parts", PARTS.length === 4);
  t("part ids 1..4", PARTS.map(p => p.id).join(",") === "1,2,3,4");

  let dup = [];
  for (const p of PARTS) {
    const ids = [...p.modules.map(m => m.id), p.summary.id];
    if (new Set(ids).size !== ids.length) dup.push(`p${p.id}`);
    for (const [, items] of p.nav) for (const [id] of items) {
      if (!ids.includes(id)) { fail++; console.log(`FAIL nav anchor p${p.id}: ${id}`); }
      else pass++;
    }
    t(`summary p${p.id}`, !!p.summary.title && p.summary.cols.length >= 3);
  }
  t("no dup module ids", dup.length === 0, dup.join(","));

  // all seven user operations are present as modules m5-m8, m10-m13
  for (const id of ["m5","m6","m7","m8","m10","m11","m12","m13"]) {
    t(`operation module ${id} exists`, PARTS.some(p => p.modules.some(m => m.id === id)));
  }
  // vendor lines named in the brief
  for (const vendor of ["Meccanica Moderna", "Casarini Robotica", "Cyklop"]) {
    t(`vendor named: ${vendor}`, html.includes(vendor));
  }

  // CONTROL coverage for non-ref modules
  for (const p of PARTS) for (const m of p.modules) {
    if (m.id.startsWith("ref-")) continue;
    const c = CONTROL[m.id];
    t(`CONTROL ${m.id}`, !!c && c.g.length === 2 && c.q.length === 3 && c.q.every(([q, a]) => q.length > 5 && a.length > 10));
  }

  // FIGS referenced exist and render
  const figRefs = new Set([...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]));
  for (const n of figRefs) {
    t(`FIG ${n} exists`, typeof FIGS[n] === "function");
    if (FIGS[n]) {
      let svg = "";
      try { svg = FIGS[n](); } catch (e) { fail++; console.log(`FAIL FIG ${n} render:`, e.message); continue; }
      t(`FIG ${n} svg ok`, svg.includes("<svg") && !svg.includes("undefined") && !svg.includes("NaN"));
      t(`FIG ${n} no numeric dasharray`, !/stroke-dasharray="\d+(\.\d+)?"/.test(svg));
      t(`FIG ${n} no bare sL attr`, !/\ssL(?=[>\s/])/.test(svg));
      t(`FIG ${n} valid numeric rx`, !/\srx="[^0-9.-]/.test(svg));
    }
  }
  for (const k of Object.keys(FIGS)) t(`FIG ${k} used`, figRefs.has(+k));
  t("figures exactly 10", Object.keys(FIGS).length === 10, String(Object.keys(FIGS).length));
  const figSeq = [...html.matchAll(/\bFIG\(\s*(\d+)\s*,/g)].map(m => +m[1]);
  t("FIG reading order 1..N", figSeq.join(",") === [...figSeq].sort((a, b) => a - b).join(",") && figSeq.every((v, i) => v === i + 1), figSeq.join(","));
  const figDefs = [...main.matchAll(/^(\d+):\(\)=>/gm)].map(m => +m[1]);
  t("FIG definitions in numeric order", figDefs.join(",") === figDefs.map((_, i) => i + 1).join(","), figDefs.join(","));

  // WID refs subset of WIDGETS keys
  const widRefs = new Set([...html.matchAll(/\bWID\(\s*"(\w+)"/g)].map(m => m[1]));
  const wstart = main.indexOf("const WIDGETS={");
  const wkeys = new Set([...main.slice(wstart).matchAll(/\n(\w+)\(root(?:,snapshot=false)?\)\{/g)].map(m => m[1]));
  for (const w of widRefs) t(`WID ${w} implemented`, wkeys.has(w), [...wkeys].join(","));
  for (const w of wkeys) t(`widget ${w} used`, widRefs.has(w));
  t("widgets exactly 11", wkeys.size === 11, String(wkeys.size));

  // xref anchors
  const anchorsByPart = {};
  for (const p of PARTS) anchorsByPart[p.id] = new Set([...p.modules.map(m => m.id), p.summary.id]);
  const xrefCalls = [...main.matchAll(/\bxref\(\s*(\d+)\s*,\s*"([\w-]+)"/g)];
  t("xref helper used in PARTS (>=4)", xrefCalls.length >= 4, String(xrefCalls.length));
  for (const m of html.matchAll(/href="#p(\d)-([\w-]+)"/g)) {
    const [, pid, a] = m;
    t(`xref p${pid}-${a}`, anchorsByPart[pid]?.has(a), "");
  }

  // engineering & regulatory anchors (P1 + v1.4)
  for (const key of ["1630", "15415", "31311-2022", "25951-83", "33757-2016", "EUMOS 40509", "SSCC-18", "LOTO", "термотрансфер", "Cravatta", "HRPallet", "CFH-1", "EcoStretch", "31.08.2027", "29.02.2028", "1250 кг"]) {
    t(`standard/physics present: ${key}`, html.includes(key));
  }

  // defects (exact count is part of the published contract)
  t("defects exactly 22", DEFECTS.length === 22, String(DEFECTS.length));
  for (const d of DEFECTS) {
    t(`defect group ${d[0]}`, d[1] in DGROUPS && d[1] !== "all");
    t(`defect fields ${d[0]}`, d.length === 6 && d.every(x => typeof x === "string" && x.length > 3));
  }
  const diagSlice = main.slice(main.indexOf("const DIAG=["));
  const diagNames = [...diagSlice.slice(0, diagSlice.indexOf("];")).matchAll(/\["[^"]+","([^"]+)"]/g)].map(m => m[1]);
  t("diagwiz covers all defects", diagNames.length === DEFECTS.length, `${diagNames.length}/${DEFECTS.length}`);
  t("diagwiz no duplicates", new Set(diagNames).size === diagNames.length);
  for (const d of DEFECTS) t(`diagwiz covers: ${d[0]}`, diagNames.includes(d[0]));

  // linkTerms targets must find >=1 glossary entry
  const termsSlice = main.slice(main.indexOf("const terms="), main.indexOf("];", main.indexOf("const terms=")));
  const linkPairs = [...termsSlice.matchAll(/\["([^"]+)","([^"]+)"]/g)];
  t("linkTerms pairs parsed", linkPairs.length >= 5, String(linkPairs.length));
  for (const [, , q] of linkPairs) {
    const needle = q.toLowerCase();
    const hit = GLOSSARY.some((g, i) => (g[0] + " " + g[1] + " " + (GLOSSARY_EN[i] || "")).toLowerCase().includes(needle));
    t(`linkTerms q -> glossary: ${q}`, hit);
  }

  // glossary (exact count is part of the published contract)
  t("glossary EN parallel, exactly 55", GLOSSARY.length === GLOSSARY_EN.length && GLOSSARY.length === 55,
    `${GLOSSARY.length}/${GLOSSARY_EN.length}`);

  // mixed Cyrillic/Latin adjacent letters in book data
  {
    const mixed = [];
    const walk = (v, path) => {
      if (typeof v === "string") {
        const m = v.match(/(?:[А-Яа-яЁё][A-Za-z]|[A-Za-z][А-Яа-яЁё])/);
        if (m) mixed.push(path + ":" + m[0]);
      } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${path}[${i}]`));
      else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
    };
    walk(PARTS, "PARTS"); walk(CONTROL, "CONTROL"); walk(DEFECTS, "DEFECTS");
    walk(GLOSSARY, "GLOSSARY"); walk(GLOSSARY_EN, "GLOSSARY_EN"); walk(CHECKLIST, "CHECKLIST");
    t("no mixed-script typos in book data", mixed.length === 0, mixed.slice(0, 8).join(", "));
  }

  // monitor + checklist shapes
  t("monitor entries", Object.keys(MONITOR).length >= 3 && Object.values(MONITOR).every(m => m.segs.length >= 2 && typeof m.zone === "function"));
  const ckTotal = CHECKLIST.reduce((s, g) => s + g[1].length, 0);
  t("checklist groups and 15 items", CHECKLIST.length === 3 && ckTotal === 15, `${CHECKLIST.length}/${ckTotal}`);

  // numeric spot checks (independent recomputation of unified widget/control contracts)
  { // filmcalc + tunnel dwell: L760 H560 B100 k1.05 a70 t60 rho0.92; tunnel 3.0 m @ 12 m/min
    const W = (100 + 560) * 1.05, bag = 760 + 2 * 70, S = 2 * (W / 1000) * (bag / 1000);
    const m = S * 60 * 0.92 / 1000, dwell = 3.0 / 12 * 60;
    t("film width 693 mm", Math.abs(W - 693) < 1e-9, String(W));
    t("film bag 900 mm", bag === 900);
    t("film area 1,25 m2", Math.abs(S - 1.2474) < 1e-5, String(S));
    t("film mass 0,069 kg", Math.abs(m - 0.06886) < 0.0005, String(m));
    t("tunnel dwell 15 s", Math.abs(dwell - 15) < 1e-9);
    // secondary film over +20 mm segments: 780x580x120
    const W2 = (120 + 580) * 1.05, bag2 = 780 + 2 * 70, S2 = 2 * (W2 / 1000) * (bag2 / 1000);
    const m2 = S2 * 60 * 0.92 / 1000;
    t("secondary film 735x920 mm / 75 g", Math.abs(W2 - 735) < 1e-9 && bag2 === 920 && Math.abs(m2 - 0.0746) < 0.0005, `${W2}x${bag2} m=${m2}`);
  }
  { // EAN-13 & SSCC-18 check digits GS1
    const code = "460123456789"; let sum = 0;
    for (let i = 0; i < 12; i++) sum += i % 2 === 0 ? +code[i] : 3 * (+code[i]);
    const chk = (10 - (sum % 10)) % 10;
    t("ean13 sum 117", sum === 117, String(sum));
    t("ean13 check 3", chk === 3, String(chk));
    t("ean13 full code in book", html.includes("4601234567893"));
    const ss = "04601234500000001"; let ssum = 0;
    for (let i = 0; i < 17; i++) ssum += (16 - i) % 2 === 0 ? 3 * (+ss[i]) : +ss[i];
    t("sscc18 check 2", ((10 - (ssum % 10)) % 10) === 2, String(ssum));
  }
  { // palletcalc: 780x580x120, 14 kg, 9 layers, tare 25, pallet height 144, pallet 1200x800
    const n1 = Math.floor(1200 / 780) * Math.floor(800 / 580);
    const n2 = Math.floor(1200 / 580) * Math.floor(800 / 780);
    const per = Math.max(n1, n2), tot = per * 9;
    t("pallet layer 2 (rotated)", per === 2 && n2 > n1, `${per} n1=${n1} n2=${n2}`);
    t("pallet total 18, height 1224, gross 277", tot === 18 && 9 * 120 + 144 === 1224 && tot * 14 + 25 === 277);
    t("monitor gross catches +-1 radiator", MONITOR.gross.zone(277) === "ok" && MONITOR.gross.zone(277 - 14) === "stop" && MONITOR.gross.zone(277 + 14) === "stop");
    t("monitor strap stops above weld margin", MONITOR.strap.zone(1000) === "ok" && MONITOR.strap.zone(1300) === "stop");
  }
  { // strapcalc: 1000 N on 12 x 0.6 mm, strength 260 MPa
    const stress = 1000 / (12 * 0.6);
    t("strap stress 139 MPa", Math.abs(stress - 138.888) < 0.01, String(stress));
    t("strap util 53 %", Math.abs(stress / 260 * 100 - 53.42) < 0.05);
  }
  { // stretchcalc: per 4.0 m, H1200, W500, overlap 50%, k2, t20, rho0.92
    const turns = 1200 / (500 * 0.5), wrap = turns * 4.0, roll = wrap / 2, mass = roll * 0.5 * 20 * 0.92;
    t("stretch turns 4,8", Math.abs(turns - 4.8) < 1e-9);
    t("stretch roll 9,6 m", Math.abs(roll - 9.6) < 1e-9);
    t("stretch mass 88 g", Math.abs(mass - 88.32) < 0.01, String(mass));
  }
  { // linecalc: 18/10/6/15/24/20/8 s, 480 min, downtime 10%, 18/pallet
    const ts = [18, 10, 6, 15, 24, 20, 8], bottle = Math.max(...ts), idx = ts.indexOf(bottle);
    const outN = 480 * 60 * 0.9 / bottle;
    t("line bottleneck op5 24 s", bottle === 24 && idx === 4);
    t("line output 1080 pcs / 60 pallets", outN === 1080 && outN / 18 === 60);
  }

  // no output-id / input-id collisions
  const outIds = new Set([...main.matchAll(/\bout\("(\w+)"/g)].map(m => m[1]));
  const inIds = new Set([...main.matchAll(/id="(\w+)"/g)].map(m => m[1]));
  const collide = [...outIds].filter(id => inIds.has(id));
  t("no out/input id collisions", collide.length === 0, collide.join(","));
}

// version consistency & P2 shells
const vcount = [...html.matchAll(/1\.4 от 21 декабря 2026/g)].length;
t("version 1.4 present x2+", vcount >= 2, String(vcount));
t("quiz modal and printAllBtn present", html.includes('id="quizModal"') && html.includes('id="printAllBtn"'));
t("print CSS resets dark theme vars", /@media print\{[\s\S]*--ink:#111/.test(html));
t("DataMatrix label escapes <GS>", html.includes("используйте &lt;GS&gt; или ASCII 29"));
t("no powder keys left", !/pc-|PowderCoat/.test(html));
t("no hpdc keys left", !/hpdc-/.test(html));
t("no placeholder markers", !/__[A-Z0-9_]+__/.test(html));

// documentation consistency
const plan = fs.readFileSync(path.join(root, "DEVELOPMENT_PLAN.md"), "utf8");
const planCurrent = plan.slice(plan.indexOf("## 3. Индекс разделов"));
t("plan has current-state sections", planCurrent.length > 0);
t("plan current catalog 22", planCurrent.includes("Каталог 22 дефектов"));
t("plan current diagwiz 22/22", planCurrent.includes("(22/22)"));
t("plan current glossary 55", planCurrent.includes("из 55"));
t("plan current catalog limit 22", planCurrent.includes("Каталог дефектов (22)"));


// ILL-04. Те же функции, которые вызывают рисунки и виджеты пособия.
{
  const start = main.indexOf("const ILL=(()=>{");
  const end = main.indexOf("const FIGS={", start);
  const ill = vm.runInNewContext(main.slice(start, end) + "\nILL");
  const first = ill.stage(), second = ill.stage();
  const ids = s => [...s.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
  const check = (condition, message) => t(message, condition);
  check(!/NaN|undefined|Infinity/.test(first) && first.includes('role="img"'), "ILL-04 · роль и конечные координаты");
  check(ids(first).length > 0 && ids(first).every(id => !ids(second).includes(id)), "ILL-04 · независимые SVG для урока и печати");

  const codes = Array.from({length:18}, (_, i) => "K" + i);
  check(ill.matchesLoad(codes, [...codes].reverse()), "PK09 · полный состав в другом порядке");
  for (const sample of [null, [], codes.slice(1), [...codes.slice(1),codes[1]], [...codes.slice(1),"other"]]) {
    check(!ill.matchesLoad(codes, sample), "PK09 · недостоверный состав удержан");
  }
  const calc = (shifts, masses=[1,1,1,1]) => ill.pkCalc({shifts, masses});
  const shifted = [0,12,34,60];
  check(calc([0,0,0,0]).x === 110 && calc(shifted).x === 136.5 &&
    Math.abs(calc(shifted,[1,1,1,3]).x - 886/6) < 1e-8, "PK10 · сумма моментов и масса");
  for (const x of [0,220]) check(calc(Array(4).fill(x-110)).status === "На границе опоры", "PK10 · граница " + x);
  check(calc([110,110,110,110.001]).status === "За границей опоры", "PK10 · статус до округления");
  for (const mass of ["","0","-1","1.0001","NaN"]) check(!calc(shifted,[1,1,1,mass]).ok, "PK10 · неверная масса " + mass);

  // ILL-05.2. Все кадры проверяются теми же функциями, что и при перелистывании.
  for (const [n,count] of [[3,6],[8,8]]) {
    const prints = ill.printScene(n);
    const frames = Array.from({length:count}, (_,i) => ill.sceneFrame(n,i));
    const together = frames.join("") + prints;
    check(frames.every(s => (s.match(/role="img"/g)||[]).length === 2) &&
      !/NaN|undefined|Infinity/.test(together), "FIG " + n + " · две проекции в каждом кадре");
    check(new Set(ids(together)).size === ids(together).length, "FIG " + n + " · независимые заливки");
    check((prints.match(/class="iSheet"/g)||[]).length === 6 && prints.includes("<table>") &&
      !prints.includes("<button"), "FIG " + n + " · печать без управления");
  }
  for (let i=0; i<6; i++) {
    const frame = ill.sceneFrame(3,i);
    check(frame.includes("А-01") && (frame.match(/data-mark="A-01"/g)||[]).length === (i>=2?2:0),
      "PK03 · изделие и шов в двух видах, кадр " + (i+1));
  }
  check(ill.sceneRow(3,2).join("/") === "А-01/надет/есть/есть" &&
    ill.sceneRow(3,3).join("/") === "А-01/надет/есть/нет", "PK03 · отделение после сварки");
  check(ill.sceneRow(8,3).join("/") === "3/0/0/500", "PK08 · три оборота без подъёма");
  check(ill.sceneRow(8,4)[2] === "125" && ill.sceneRow(8,5).join("/") === "3/1/250/250" &&
    ill.sceneRow(8,7).join("/") === "3/2/500/250", "PK08 · подъём за половину, один и два оборота");
  check(ill.filmStep(500,0) === 500 && ill.filmStep(500,50) === 250 && ill.filmStep(500,75) === 125,
    "M12 · нулевой и частичный нахлёст");
// ILL-06. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[2, ["Вмятина", "Скол"]], [4, ["Торцевая защита"]], [7, ["Замкнутый контур"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-06 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-06 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-06 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-06 · ${n} · геометрия и пояснения`);
    });
  }

// ILL-08. Проверка всех состояний, включая невидимые на экране при печати.
  for(const [n,names] of [[1, ["Маршрут", "Расхождение"]], [5, ["Совпадение", "Нет чтения", "Чужой код"]], [6, ["Пример 500/10", "Калькулятор M10"]]]){
    const paper=ill.printCut(n),seen=new Set(ids(paper));
    check(seen.size===ids(paper).length && (paper.match(/class="iPair"/g)||[]).length===names.length,`ILL-08 · ${n} · печать`);
    names.forEach((name,i)=>{
      const s=ill.cutFrame(n,i);
      check(s.includes(name) && paper.includes(name) && (s.match(/role="img"/g)||[]).length>=2,`ILL-08 · ${n} · ${name}`);
      check(ids(s).every(id=>!seen.has(id)) && [...s.matchAll(/url\(#([^)]+)\)/g)].every(m=>ids(s).includes(m[1])),`ILL-08 · ${n} · локальные заливки`);
      check(!/NaN|Infinity|undefined/.test(s+paper) && paper.includes('Проверка'),`ILL-08 · ${n} · геометрия и пояснения`);
    });
  }
  const def8=ill.layer8(1200,800,580,780,2,1,0);
  check(def8.x===20 && def8.y===10 && def8.nx*def8.ny===2 && !ill.layer8(1200,800,1500,780,0,1,0),'PK06 · отступы и отсутствие места');
  check(ill.layer8(1200,800,580,780,2,1,10).x===15,'PK06 · зазор учтён один раз');
  check(['Шаг 4','Проверка чтения','Проверка привязки'].every((t,i)=>ill.cutFrame(5,i).includes(t)),'PK05 · три исхода');

}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
