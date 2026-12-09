#!/usr/bin/env python3
"""THE ZOMBIE AD FINDER — independent checker (EP51).
A second implementation of SPEC.md, written separately from the page's engine, so the
page's arithmetic can be checked:  python3 checker.py plan.csv ads.csv [window tol nolead]
Prints the same report JSON the engine returns. All money in integer cents."""
import sys, json, re, io, csv


def key(name):
    return re.sub(r"\s+", " ", name.strip()).lower()


def is_date(s):
    m = re.fullmatch(r"(\d{4})-(\d{2})-(\d{2})", s)
    if not m:
        return False
    y, mo, d = int(m[1]), int(m[2]), int(m[3])
    if not (1 <= mo <= 12) or d < 1:
        return False
    dim = [31, 29 if (y % 4 == 0 and y % 100 != 0) or y % 400 == 0 else 28,
           31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    return d <= dim[mo - 1]


def is_month(s):
    m = re.fullmatch(r"(\d{4})-(\d{2})", s)
    return bool(m) and 1 <= int(m[2]) <= 12


def midx(ym):
    return int(ym[:4]) * 12 + int(ym[5:7]) - 1


def imonth(i):
    return f"{i // 12}-{i % 12 + 1:02d}"


def dmidx(d):
    return int(d[:4]) * 12 + int(d[5:7]) - 1


MONEY = re.compile(r"\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?")
NUM = re.compile(r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?")
INT = re.compile(r"(?:\d{1,3}(?:,\d{3})+|\d+)")


def money_cents(s):
    s = s.strip()
    if not MONEY.fullmatch(s):
        return None
    t = s.replace("$", "").replace(",", "")
    if "." in t:
        a, b = t.split(".")
        return int(a) * 100 + int((b + "00")[:2])
    return int(t) * 100


def hundredths(s):
    s = s.strip()
    if not NUM.fullmatch(s):
        return None
    t = s.replace(",", "")
    if "." in t:
        a, b = t.split(".")
        return int(a) * 100 + int((b + "00")[:2])
    return int(t) * 100


def int_val(s):
    s = s.strip()
    return int(s.replace(",", "")) if INT.fullmatch(s) else None


def dollars(c):
    return f"{c // 100:,}.{c % 100:02d}"


def half_up(a, b):
    return (2 * a + b) // (2 * b)


def read_file(text, fname, expect, map_row):
    text = text.lstrip("﻿")
    rows = list(csv.reader(io.StringIO(text)))
    out = {"kept": [], "refused": [], "data_rows": 0, "header_ok": False}
    hi, header = -1, None
    for r, row in enumerate(rows):
        if len(row) == 1 and row[0].strip() == "":
            continue
        if not row:
            continue
        hi, header = r, [h.strip().lower() for h in row]
        break
    want = [h.lower() for h in expect]
    ok = header is not None and len(header) == len(want) and all(w in header for w in want)
    if not ok:
        out["refused"].append({"file": fname, "line": 1,
                               "why": "header mismatch — expected: " + ", ".join(expect)})
        return out
    out["header_ok"] = True
    pos = {w: header.index(w) for w in want}
    for r in range(hi + 1, len(rows)):
        raw = rows[r]
        if not raw or (len(raw) == 1 and raw[0].strip() == ""):
            continue
        out["data_rows"] += 1
        line = r + 1
        if len(raw) != len(want):
            out["refused"].append({"file": fname, "line": line,
                                   "why": f"row has {len(raw)} fields, header has {len(want)}"})
            continue
        res = map_row(lambda n: raw[pos[n]], line)
        if isinstance(res, str):
            out["refused"].append({"file": fname, "line": line, "why": res})
        else:
            out["kept"].append(res)
    return out


def read_plan(text):
    def mr(get, line):
        name = get("campaign").strip()
        if not name:
            return "empty campaign name"
        st = get("starts").strip()
        if not is_date(st):
            return f"Starts is not a real YYYY-MM-DD date: “{get('starts').strip()}”"
        en = get("ends").strip()
        if en and not is_date(en):
            return f"Ends is not a real YYYY-MM-DD date: “{en}”"
        if en and en < st:
            return f"ends before it starts ({en} < {st})"
        cap = money_cents(get("monthly cap"))
        if cap is None or cap <= 0:
            return f"Monthly Cap is not a positive dollar amount: “{get('monthly cap').strip()}”"
        return {"name": name, "key": key(name), "starts": st, "ends": en, "cap": cap, "line": line}
    return read_file(text, "plan", ["Campaign", "Starts", "Ends", "Monthly Cap"], mr)


def read_ads(text):
    def mr(get, line):
        mo = get("month").strip()
        if not is_month(mo):
            return f"Month is not YYYY-MM: “{mo}”"
        name = get("campaign").strip()
        if not name:
            return "empty campaign name"
        st_raw = get("status").strip()
        st = st_raw.lower()
        if st not in ("enabled", "paused", "removed"):
            return f"Status is not Enabled / Paused / Removed: “{st_raw}”"
        sp = money_cents(get("spend"))
        if sp is None:
            return f"Spend is not a dollar amount: “{get('spend').strip()}”"
        cl = int_val(get("clicks"))
        if cl is None:
            return f"Clicks is not a whole number: “{get('clicks').strip()}”"
        cv = hundredths(get("conversions"))
        if cv is None:
            return f"Conversions is not a number: “{get('conversions').strip()}”"
        return {"month": mo, "name": name, "key": key(name), "status": st,
                "spend": sp, "clicks": cl, "conv": cv, "line": line}
    return read_file(text, "ads", ["Month", "Campaign", "Status", "Spend", "Clicks", "Conversions"], mr)


def dedup_plan(kept, held):
    by = {}
    for r in kept:
        by.setdefault(r["key"], []).append(r)
    out = []
    for k, g in by.items():
        g = sorted(g, key=lambda r: (r["starts"], r["cap"], r["ends"], r["name"], r["line"]))
        out.append(g[0])
        for r in g[1:]:
            held.append({"file": "plan", "line": r["line"],
                         "why": f"duplicate campaign “{r['name']}” — the earlier-sorting row is kept"})
    return out


def dedup_ads(kept, held):
    by = {}
    for r in kept:
        by.setdefault((r["month"], r["key"]), []).append(r)
    out = []
    for k, g in by.items():
        g = sorted(g, key=lambda r: (r["spend"], r["clicks"], r["conv"], r["status"], r["name"], r["line"]))
        out.append(g[0])
        for r in g[1:]:
            held.append({"file": "ads", "line": r["line"],
                         "why": f"duplicate row for {r['month']} “{r['name']}” — the earlier-sorting row is kept"})
    return out


def core(plan_kept, ads_kept, dials):
    held = []
    plan = dedup_plan(plan_kept, held)
    ads = dedup_ads(ads_kept, held)
    plan_by = {p["key"]: p for p in plan}
    ads = sorted(ads, key=lambda r: (r["month"], r["key"], r["spend"]))
    newest = max((r["month"] for r in ads), default=None)
    oldest = min((r["month"] for r in ads), default=None)
    win_start, span = None, 0
    if newest is not None:
        win_start = oldest if dials["windowMonths"] == 0 else imonth(midx(newest) - (dials["windowMonths"] - 1))
        span = midx(newest) - midx(win_start) + 1
    in_win, out_n, out_c = [], 0, 0
    for r in ads:
        if newest is not None and r["month"] >= win_start:
            in_win.append(r)
        else:
            out_n += 1
            out_c += r["spend"]
    audited = clean = conv_total = ladder = 0
    findings = []
    buckets = {b: {"n": 0, "cents": 0} for b in ("notInPlan", "zombie", "beforeStart", "overCap")}
    for r in in_win:
        audited += r["spend"]
        conv_total += r["conv"]
        ladder += 1
        p = plan_by.get(r["key"])
        f = None
        if p is None:
            if r["spend"] > 0:
                f = ("NOT_IN_PLAN", "notInPlan", r["spend"], "appears in no plan row")
        elif p["ends"] and midx(r["month"]) > dmidx(p["ends"]):
            if r["spend"] > 0:
                f = ("ZOMBIE", "zombie", r["spend"], "the plan ended this campaign on " + p["ends"])
        elif midx(r["month"]) < dmidx(p["starts"]):
            if r["spend"] > 0:
                f = ("BEFORE_START", "beforeStart", r["spend"], "the plan starts this campaign on " + p["starts"])
        elif r["spend"] > p["cap"] + dials["tolCents"]:
            f = ("OVER_CAP", "overCap", r["spend"] - p["cap"],
                 f"${dollars(r['spend'])} against a ${dollars(p['cap'])} cap")
        if f:
            flag, b, cents, why = f
            findings.append({"month": r["month"], "campaign": r["name"], "flag": flag, "cents": cents, "why": why})
            buckets[b]["n"] += 1
            buckets[b]["cents"] += cents
            clean += p["cap"] if flag == "OVER_CAP" else 0
        else:
            clean += r["spend"]
    leak = sum(buckets[b]["cents"] for b in buckets)

    no_lead = {"suppressed": False, "note": "", "rows": [], "cents": 0, "n": 0}
    if newest is not None and conv_total == 0 and in_win:
        no_lead["suppressed"] = True
        no_lead["note"] = "conversion tracking looks broken — no month recorded a single conversion"
    else:
        for r in in_win:
            if r["conv"] == 0 and r["spend"] >= dials["noLeadCents"]:
                no_lead["rows"].append({"month": r["month"], "campaign": r["name"], "cents": r["spend"]})
                no_lead["cents"] += r["spend"]
                no_lead["n"] += 1

    silent = []
    if newest is not None:
        by_km = {(r["key"], r["month"]): r for r in in_win}
        for p in sorted(plan, key=lambda p: p["key"]):
            lo = max(midx(win_start), dmidx(p["starts"]))
            hi = min(midx(newest), midx(newest) if not p["ends"] else dmidx(p["ends"]))
            months = []
            for m in range(lo, hi + 1):
                r = by_km.get((p["key"], imonth(m)))
                if r is None or r["spend"] == 0:
                    months.append(imonth(m))
            if months:
                silent.append({"campaign": p["name"], "months": months, "n": len(months)})

    return {"held": held, "in_win": in_win, "newest": newest, "win_start": win_start, "span": span,
            "out_n": out_n, "out_c": out_c, "audited": audited, "clean": clean, "leak": leak,
            "buckets": buckets, "findings": findings, "conv_total": conv_total,
            "no_lead": no_lead, "silent": silent, "ladder": ladder}


def shuffled(arr):
    a = list(arr)
    s = 48271
    for i in range(len(a) - 1, 0, -1):
        s = (s * 48271) % 2147483647
        j = s % (i + 1)
        a[i], a[j] = a[j], a[i]
    return a


def strip_volatile(c):
    return json.dumps({
        "a": c["audited"], "l": c["leak"], "cl": c["clean"], "b": c["buckets"], "f": c["findings"],
        "nl": c["no_lead"], "s": c["silent"], "n": c["newest"], "w": c["win_start"],
        "o": [c["out_n"], c["out_c"]],
        "h": sorted(c["held"], key=lambda h: (h["file"], h["line"]))}, sort_keys=True)


def audit(plan_csv, ads_csv, dials=None):
    d = {"windowMonths": 12, "tolCents": 2500, "noLeadCents": 10000}
    if dials:
        d.update(dials)
    P, A = read_plan(plan_csv), read_ads(ads_csv)
    c = core(P["kept"], A["kept"], d)
    refused = sorted(P["refused"] + A["refused"], key=lambda r: (r["file"], r["line"]))
    held = sorted(c["held"], key=lambda h: (h["file"], h["line"]))

    checks = []
    p_rows, a_rows = P["data_rows"], A["data_rows"]
    p_ref, a_ref = len(P["refused"]), len(A["refused"])
    ref_ok = (P["header_ok"] and A["header_ok"]
              and (p_ref == 0 if p_rows == 0 else p_ref * 10 <= p_rows)
              and (a_ref == 0 if a_rows == 0 else a_ref * 10 <= a_rows))
    checks.append({"name": "refusals under 10% per file", "pass": ref_ok,
                   "detail": f"plan {p_ref}/{p_rows} · ads {a_ref}/{a_rows}"
                             + ("" if P["header_ok"] and A["header_ok"] else " · header mismatch")})
    cons_ok = c["clean"] + c["leak"] == c["audited"]
    checks.append({"name": "clean + leak = audited, to the cent", "pass": cons_ok,
                   "detail": f"${dollars(c['clean'])} + ${dollars(c['leak'])} = ${dollars(c['audited'])}"})
    readd = sum(c["buckets"][b]["cents"] for b in c["buckets"])
    checks.append({"name": "findings re-add to the leak", "pass": readd == c["leak"],
                   "detail": f"${dollars(readd)} = ${dollars(c['leak'])}"})
    c2 = core(shuffled(P["kept"]), shuffled(A["kept"]), d)
    shuf_ok = strip_volatile(c) == strip_volatile(c2)
    checks.append({"name": "same answer with the rows shuffled", "pass": shuf_ok,
                   "detail": "identical report" if shuf_ok else "the report changed with row order"})
    ladder_ok = c["ladder"] == len(c["in_win"])
    checks.append({"name": "every audited month judged exactly once", "pass": ladder_ok,
                   "detail": f"{c['ladder']} of {len(c['in_win'])} rows"})
    ok = all(ch["pass"] for ch in checks)

    withheld = not ok
    leak_pct = half_up(c["leak"] * 1000, c["audited"]) if c["audited"] > 0 else None
    cpl = half_up(c["audited"] * 100, c["conv_total"]) if c["conv_total"] > 0 else None
    verdict = ("WITHHELD" if withheld else "GREEN" if c["leak"] == 0
               else "RED" if leak_pct is not None and leak_pct > 100 else "AMBER")
    empty_b = {b: {"n": 0, "cents": 0} for b in ("notInPlan", "zombie", "beforeStart", "overCap")}
    return {
        "dials": d,
        "months": {"newest": c["newest"], "start": c["win_start"], "span": c["span"]},
        "audited": c["audited"],
        "leak": None if withheld else c["leak"],
        "clean": None if withheld else c["clean"],
        "cpl": None if withheld else cpl,
        "leakPct": None if withheld else leak_pct,
        "buckets": empty_b if withheld else c["buckets"],
        "findings": [] if withheld else c["findings"],
        "noLead": {"suppressed": False, "note": "", "rows": [], "cents": 0, "n": 0} if withheld else c["no_lead"],
        "silent": [] if withheld else c["silent"],
        "held": held, "refused": refused,
        "outOfWindow": {"n": c["out_n"], "cents": c["out_c"]},
        "verdict": verdict,
        "selfAudit": {"pass": ok, "checks": checks},
    }


if __name__ == "__main__":
    plan = open(sys.argv[1], encoding="utf-8").read()
    ads = open(sys.argv[2], encoding="utf-8").read()
    dials = {}
    if len(sys.argv) > 3:
        dials = {"windowMonths": int(sys.argv[3]), "tolCents": int(sys.argv[4]), "noLeadCents": int(sys.argv[5])}
    print(json.dumps(audit(plan, ads, dials), indent=1, ensure_ascii=False))
