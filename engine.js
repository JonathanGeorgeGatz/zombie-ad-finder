/* THE ZOMBIE AD FINDER — engine (EP51). Pure function, no DOM, no network, no clock.
   window.ENGINE.audit(planCsv, adsCsv, dials) -> report   (see SPEC.md; all money integer cents) */
(function (root) {
  "use strict";

  // ---------- CSV ----------
  function parseCsv(text) {
    var rows = [], row = [], cur = "", q = false, i = 0, c;
    text = String(text).replace(/^﻿/, "");
    while (i < text.length) {
      c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i += 2; continue; } q = false; i++; continue; }
        cur += c; i++; continue;
      }
      if (c === '"') { q = true; i++; continue; }
      if (c === ",") { row.push(cur); cur = ""; i++; continue; }
      if (c === "\n" || c === "\r") {
        if (c === "\r" && text[i + 1] === "\n") i++;
        row.push(cur); rows.push(row); row = []; cur = ""; i++; continue;
      }
      cur += c; i++;
    }
    row.push(cur); rows.push(row);
    return rows;
  }
  function key(name) { return name.trim().toLowerCase().replace(/\s+/g, " "); }
  function isDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); if (!m) return false;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1) return false;
    var dim = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d <= dim[mo - 1];
  }
  function monthIdx(ym) { var m = /^(\d{4})-(\d{2})$/.exec(ym); return +m[1] * 12 + (+m[2] - 1); }
  function idxMonth(i) { var y = Math.floor(i / 12), m = i % 12 + 1; return y + "-" + (m < 10 ? "0" : "") + m; }
  function isMonth(s) { var m = /^(\d{4})-(\d{2})$/.exec(s); return !!m && +m[2] >= 1 && +m[2] <= 12; }
  function dateMonthIdx(d) { return +d.slice(0, 4) * 12 + (+d.slice(5, 7) - 1); }
  var MONEY = /^\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
  function moneyCents(s) {
    s = s.trim(); if (!MONEY.test(s)) return null;
    var t = s.replace(/[$,]/g, "").split(".");
    return (+t[0]) * 100 + (t[1] ? +((t[1] + "00").slice(0, 2)) : 0);
  }
  var NUMC = /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?$/;
  function hundredths(s) {
    s = s.trim(); if (!NUMC.test(s)) return null;
    var t = s.replace(/,/g, "").split(".");
    return (+t[0]) * 100 + (t[1] ? +((t[1] + "00").slice(0, 2)) : 0);
  }
  var INTC = /^(?:\d{1,3}(?:,\d{3})+|\d+)$/;
  function intVal(s) { s = s.trim(); return INTC.test(s) ? +s.replace(/,/g, "") : null; }
  function dollars(c) {
    var s = Math.floor(c / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return s + "." + (c % 100 < 10 ? "0" : "") + (c % 100);
  }
  function halfUpDiv(a, b) { return Math.floor((2 * a + b) / (2 * b)); }

  // ---------- file readers ----------
  function readFile(text, file, expect, mapRow) {
    var rows = parseCsv(text), out = { kept: [], held: [], refused: [], dataRows: 0, headerOk: false };
    var hi = -1, header = null;
    for (var r = 0; r < rows.length; r++) {
      if (rows[r].length === 1 && rows[r][0].trim() === "") continue;
      hi = r; header = rows[r].map(function (h) { return h.trim().toLowerCase(); }); break;
    }
    var want = expect.map(function (h) { return h.toLowerCase(); });
    var pos = {};
    var ok = !!header && header.length === want.length;
    if (ok) for (var w = 0; w < want.length; w++) {
      var p = header.indexOf(want[w]);
      if (p < 0) { ok = false; break; }
      pos[want[w]] = p;
    }
    if (!ok) {
      out.refused.push({ file: file, line: 1, why: "header mismatch — expected: " + expect.join(", ") });
      return out;
    }
    out.headerOk = true;
    for (var r2 = hi + 1; r2 < rows.length; r2++) {
      var raw = rows[r2];
      if (raw.length === 1 && raw[0].trim() === "") continue;
      out.dataRows++;
      var line = r2 + 1;
      if (raw.length !== want.length) { out.refused.push({ file: file, line: line, why: "row has " + raw.length + " fields, header has " + want.length }); continue; }
      var get = function (name) { return raw[pos[name]]; };
      var res = mapRow(get, line);
      if (res.why) out.refused.push({ file: file, line: line, why: res.why });
      else out.kept.push(res.row);
    }
    return out;
  }

  function readPlan(text) {
    return readFile(text, "plan", ["Campaign", "Starts", "Ends", "Monthly Cap"], function (get, line) {
      var name = get("campaign").trim();
      if (!name) return { why: "empty campaign name" };
      var st = get("starts").trim();
      if (!isDate(st)) return { why: "Starts is not a real YYYY-MM-DD date: “" + get("starts").trim() + "”" };
      var en = get("ends").trim();
      if (en !== "" && !isDate(en)) return { why: "Ends is not a real YYYY-MM-DD date: “" + en + "”" };
      if (en !== "" && en < st) return { why: "ends before it starts (" + en + " < " + st + ")" };
      var cap = moneyCents(get("monthly cap"));
      if (cap === null || cap <= 0) return { why: "Monthly Cap is not a positive dollar amount: “" + get("monthly cap").trim() + "”" };
      return { row: { name: name, key: key(name), starts: st, ends: en, cap: cap, line: line } };
    });
  }

  function readAds(text) {
    return readFile(text, "ads", ["Month", "Campaign", "Status", "Spend", "Clicks", "Conversions"], function (get, line) {
      var mo = get("month").trim();
      if (!isMonth(mo)) return { why: "Month is not YYYY-MM: “" + mo + "”" };
      var name = get("campaign").trim();
      if (!name) return { why: "empty campaign name" };
      var stRaw = get("status").trim(), st = stRaw.toLowerCase();
      if (st !== "enabled" && st !== "paused" && st !== "removed") return { why: "Status is not Enabled / Paused / Removed: “" + stRaw + "”" };
      var sp = moneyCents(get("spend"));
      if (sp === null) return { why: "Spend is not a dollar amount: “" + get("spend").trim() + "”" };
      var cl = intVal(get("clicks"));
      if (cl === null) return { why: "Clicks is not a whole number: “" + get("clicks").trim() + "”" };
      var cv = hundredths(get("conversions"));
      if (cv === null) return { why: "Conversions is not a number: “" + get("conversions").trim() + "”" };
      return { row: { month: mo, name: name, key: key(name), status: st, spend: sp, clicks: cl, conv: cv, line: line } };
    });
  }

  // ---------- dedup ----------
  function dedupPlan(kept, held) {
    var by = {};
    kept.forEach(function (r) { (by[r.key] = by[r.key] || []).push(r); });
    var out = [];
    Object.keys(by).forEach(function (k) {
      var g = by[k].slice().sort(function (a, b) {
        return a.starts < b.starts ? -1 : a.starts > b.starts ? 1 :
          a.cap - b.cap || (a.ends < b.ends ? -1 : a.ends > b.ends ? 1 :
          a.name < b.name ? -1 : a.name > b.name ? 1 : a.line - b.line);
      });
      out.push(g[0]);
      g.slice(1).forEach(function (r) { held.push({ file: "plan", line: r.line, why: "duplicate campaign “" + r.name + "” — the earlier-sorting row is kept" }); });
    });
    return out;
  }
  function dedupAds(kept, held) {
    var by = {};
    kept.forEach(function (r) { var k = r.month + "\u0000" + r.key; (by[k] = by[k] || []).push(r); });
    var out = [];
    Object.keys(by).forEach(function (k) {
      var g = by[k].slice().sort(function (a, b) {
        return a.spend - b.spend || a.clicks - b.clicks || a.conv - b.conv ||
          (a.status < b.status ? -1 : a.status > b.status ? 1 :
           a.name < b.name ? -1 : a.name > b.name ? 1 : a.line - b.line);
      });
      out.push(g[0]);
      g.slice(1).forEach(function (r) { held.push({ file: "ads", line: r.line, why: "duplicate row for " + r.month + " “" + r.name + "” — the earlier-sorting row is kept" }); });
    });
    return out;
  }

  // ---------- core (runs twice: once as-is, once shuffled, must agree) ----------
  function core(planKept, adsKept, dials) {
    var held = [], plan = dedupPlan(planKept, held), ads = dedupAds(adsKept, held);
    var planBy = {};
    plan.forEach(function (p) { planBy[p.key] = p; });
    ads.sort(function (a, b) {
      return a.month < b.month ? -1 : a.month > b.month ? 1 :
        a.key < b.key ? -1 : a.key > b.key ? 1 : a.spend - b.spend;
    });
    var newest = null, oldest = null;
    ads.forEach(function (r) {
      if (newest === null || r.month > newest) newest = r.month;
      if (oldest === null || r.month < oldest) oldest = r.month;
    });
    var winStart = null, span = 0;
    if (newest !== null) {
      winStart = dials.windowMonths === 0 ? oldest : idxMonth(monthIdx(newest) - (dials.windowMonths - 1));
      span = monthIdx(newest) - monthIdx(winStart) + 1;
    }
    var inWin = [], outN = 0, outC = 0;
    ads.forEach(function (r) {
      if (newest !== null && r.month >= winStart) inWin.push(r);
      else { outN++; outC += r.spend; }
    });

    var audited = 0, clean = 0, findings = [], buckets = {
      notInPlan: { n: 0, cents: 0 }, zombie: { n: 0, cents: 0 },
      beforeStart: { n: 0, cents: 0 }, overCap: { n: 0, cents: 0 }
    };
    var convTotal = 0, ladder = 0;
    inWin.forEach(function (r) {
      audited += r.spend; convTotal += r.conv; ladder++;
      var p = planBy[r.key], f = null;
      if (!p) { if (r.spend > 0) f = { flag: "NOT_IN_PLAN", cents: r.spend, why: "appears in no plan row" }; }
      else if (p.ends !== "" && monthIdx(r.month) > dateMonthIdx(p.ends)) {
        if (r.spend > 0) f = { flag: "ZOMBIE", cents: r.spend, why: "the plan ended this campaign on " + p.ends };
      } else if (monthIdx(r.month) < dateMonthIdx(p.starts)) {
        if (r.spend > 0) f = { flag: "BEFORE_START", cents: r.spend, why: "the plan starts this campaign on " + p.starts };
      } else if (r.spend > p.cap + dials.tolCents) {
        f = { flag: "OVER_CAP", cents: r.spend - p.cap, why: "$" + dollars(r.spend) + " against a $" + dollars(p.cap) + " cap" };
      }
      if (f) {
        findings.push({ month: r.month, campaign: r.name, flag: f.flag, cents: f.cents, why: f.why });
        var b = f.flag === "NOT_IN_PLAN" ? "notInPlan" : f.flag === "ZOMBIE" ? "zombie" : f.flag === "BEFORE_START" ? "beforeStart" : "overCap";
        buckets[b].n++; buckets[b].cents += f.cents;
        clean += f.flag === "OVER_CAP" ? planBy[r.key].cap : 0;
      } else clean += r.spend;
    });
    var leak = buckets.notInPlan.cents + buckets.zombie.cents + buckets.beforeStart.cents + buckets.overCap.cents;

    var noLead = { suppressed: false, note: "", rows: [], cents: 0, n: 0 };
    if (newest !== null && convTotal === 0 && inWin.length > 0) {
      noLead.suppressed = true;
      noLead.note = "conversion tracking looks broken — no month recorded a single conversion";
    } else {
      inWin.forEach(function (r) {
        if (r.conv === 0 && r.spend >= dials.noLeadCents) { noLead.rows.push({ month: r.month, campaign: r.name, cents: r.spend }); noLead.cents += r.spend; noLead.n++; }
      });
    }

    var silent = [];
    if (newest !== null) {
      var adsByKM = {};
      inWin.forEach(function (r) { adsByKM[r.key + "\u0000" + r.month] = r; });
      plan.slice().sort(function (a, b) { return a.key < b.key ? -1 : 1; }).forEach(function (p) {
        var lo = Math.max(monthIdx(winStart), dateMonthIdx(p.starts));
        var hi = Math.min(monthIdx(newest), p.ends === "" ? monthIdx(newest) : dateMonthIdx(p.ends));
        var months = [];
        for (var m = lo; m <= hi; m++) {
          var r = adsByKM[p.key + "\u0000" + idxMonth(m)];
          if (!r || r.spend === 0) months.push(idxMonth(m));
        }
        if (months.length) silent.push({ campaign: p.name, months: months, n: months.length });
      });
    }

    return {
      held: held, ads: ads, inWin: inWin, newest: newest, winStart: winStart, span: span,
      outN: outN, outC: outC, audited: audited, clean: clean, leak: leak, buckets: buckets,
      findings: findings, convTotal: convTotal, noLead: noLead, silent: silent, ladder: ladder
    };
  }

  function shuffled(arr) { // deterministic LCG permutation
    var a = arr.slice(), s = 48271;
    for (var i = a.length - 1; i > 0; i--) {
      s = (s * 48271) % 2147483647;
      var j = s % (i + 1), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function stripVolatile(c) {
    return JSON.stringify({
      a: c.audited, l: c.leak, cl: c.clean, b: c.buckets, f: c.findings,
      nl: c.noLead, s: c.silent, n: c.newest, w: c.winStart, o: [c.outN, c.outC],
      h: c.held.slice().sort(function (x, y) { return x.file < y.file ? -1 : x.file > y.file ? 1 : x.line - y.line; })
    });
  }

  function audit(planCsv, adsCsv, dials) {
    dials = {
      windowMonths: dials && dials.windowMonths !== undefined ? +dials.windowMonths : 12,
      tolCents: dials && dials.tolCents !== undefined ? +dials.tolCents : 2500,
      noLeadCents: dials && dials.noLeadCents !== undefined ? +dials.noLeadCents : 10000
    };
    var P = readPlan(planCsv), A = readAds(adsCsv);
    var c = core(P.kept, A.kept, dials);
    var refused = P.refused.concat(A.refused).sort(function (x, y) { return x.file < y.file ? -1 : x.file > y.file ? 1 : x.line - y.line; });
    var held = c.held.slice().sort(function (x, y) { return x.file < y.file ? -1 : x.file > y.file ? 1 : x.line - y.line; });

    // ---- self-audit ----
    var checks = [];
    var pRows = P.dataRows || 0, aRows = A.dataRows || 0;
    var pRef = P.refused.length, aRef = A.refused.length;
    var refOk = P.headerOk && A.headerOk &&
      (pRows === 0 ? pRef === 0 : pRef * 10 <= pRows) &&
      (aRows === 0 ? aRef === 0 : aRef * 10 <= aRows);
    checks.push({ name: "refusals under 10% per file", pass: refOk, detail: "plan " + pRef + "/" + pRows + " · ads " + aRef + "/" + aRows + (P.headerOk && A.headerOk ? "" : " · header mismatch") });
    var consOk = c.clean + c.leak === c.audited;
    checks.push({ name: "clean + leak = audited, to the cent", pass: consOk, detail: "$" + dollars(c.clean) + " + $" + dollars(c.leak) + " = $" + dollars(c.audited) });
    var readd = c.buckets.notInPlan.cents + c.buckets.zombie.cents + c.buckets.beforeStart.cents + c.buckets.overCap.cents;
    var readdOk = readd === c.leak;
    checks.push({ name: "findings re-add to the leak", pass: readdOk, detail: "$" + dollars(readd) + " = $" + dollars(c.leak) });
    var c2 = core(shuffled(P.kept), shuffled(A.kept), dials);
    var shufOk = stripVolatile(c) === stripVolatile(c2);
    checks.push({ name: "same answer with the rows shuffled", pass: shufOk, detail: shufOk ? "identical report" : "the report changed with row order" });
    var ladderOk = c.ladder === c.inWin.length;
    checks.push({ name: "every audited month judged exactly once", pass: ladderOk, detail: c.ladder + " of " + c.inWin.length + " rows" });
    var pass = checks.every(function (ch) { return ch.pass; });

    var withheld = !pass;
    var leakPct = c.audited > 0 ? halfUpDiv(c.leak * 1000, c.audited) : null;
    var cpl = c.convTotal > 0 ? halfUpDiv(c.audited * 100, c.convTotal) : null;
    var verdict = withheld ? "WITHHELD" : c.leak === 0 ? "GREEN" : (leakPct !== null && leakPct > 100) ? "RED" : "AMBER";

    return {
      dials: dials,
      months: { newest: c.newest, start: c.winStart, span: c.span },
      audited: c.audited,
      leak: withheld ? null : c.leak,
      clean: withheld ? null : c.clean,
      cpl: withheld ? null : cpl,
      leakPct: withheld ? null : leakPct,
      buckets: withheld ? { notInPlan: { n: 0, cents: 0 }, zombie: { n: 0, cents: 0 }, beforeStart: { n: 0, cents: 0 }, overCap: { n: 0, cents: 0 } } : c.buckets,
      findings: withheld ? [] : c.findings,
      noLead: withheld ? { suppressed: false, note: "", rows: [], cents: 0, n: 0 } : c.noLead,
      silent: withheld ? [] : c.silent,
      held: held, refused: refused,
      outOfWindow: { n: c.outN, cents: c.outC },
      verdict: verdict,
      selfAudit: { pass: pass, checks: checks }
    };
  }

  var ENGINE = { audit: audit, _dollars: dollars };
  if (typeof module !== "undefined" && module.exports) module.exports = ENGINE;
  else root.ENGINE = ENGINE;
})(typeof self !== "undefined" ? self : this);
