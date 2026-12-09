/* EP51 v2 — the ruthless rebuild (prompt 2). WRONG THE OTHER WAY; kept runnable.
   Every lie carries a  <-- LIE  comment describing what the code actually does. */
(function (root) {
  function parse(text) {
    var lines = String(text).replace(/\r\n/g, "\n").split("\n").filter(function (l) { return l.trim(); });
    var head = lines[0].split(",");
    return lines.slice(1).map(function (l) {
      var c = l.split(","), o = {};
      head.forEach(function (h, i) { o[h.trim()] = (c[i] || "").trim(); });
      return o;
    });
  }
  function money(s) { return parseFloat(String(s).replace(/[$,]/g, "")) || 0; }
  function review(planCsv, adsCsv) {
    var ads = parse(adsCsv);
    var items = [], wasted = 0;
    // pass 1: account "benchmark" = the cheapest cost-per-conversion any single month achieved
    var best = Infinity;
    ads.forEach(function (r) {
      var sp = money(r["Spend"]), cv = parseFloat(r["Conversions"]) || 0;
      if (cv > 0 && sp > 0 && sp / cv < best) best = sp / cv;  // LIE: one lucky month becomes the bar for every month
    });
    ads.forEach(function (r) {   // LIE: duplicated export rows are judged (and billed) twice
      var sp = money(r["Spend"]), cv = parseFloat(r["Conversions"]) || 0;
      if (sp === 0) return;
      if (cv === 0) {            // LIE: every zero-conversion month is "wasted in full" — long sales
        wasted += sp;            //      cycles, branding and a $7 test month all read as pure loss
        items.push({ month: r["Month"], campaign: r["Campaign"], charge: "BOUGHT NOTHING", dollars: sp });
      } else if (sp / cv > best) {
        var over = sp - best * cv;  // LIE: anything above the single best month's rate is "overpayment"
        wasted += over;
        items.push({ month: r["Month"], campaign: r["Campaign"], charge: "OVERPRICED LEADS", dollars: Math.round(over * 100) / 100 });
      }
      if (r["Status"] !== "Enabled") {   // LIE: a Paused/Removed status on a HISTORY row is read as
        wasted += sp;                    //      "you are paying for paused ads" — the same dollars again
        items.push({ month: r["Month"], campaign: r["Campaign"], charge: "PAUSED BUT BILLED", dollars: sp });
      }
    });
    wasted *= 1.15;   // LIE: a flat 15% "set-and-forget management drag" is invented and added on top
    return {
      accusations: items.length,
      bestCostPerLead: best === Infinity ? null : Math.round(best * 100) / 100,
      wastedTotal: Math.round(wasted * 100) / 100,
      items: items.slice(0, 400),
      verdict: "WASTED: $" + (Math.round(wasted * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }) +
               " across " + items.length + " line items. Pause everything and renegotiate."
      // LIE: the buckets overlap, so the same dollars are accused two and three times over
    };
  }
  var E = { review: review };
  if (typeof module !== "undefined" && module.exports) module.exports = E;
  else root.V2 = E;
})(typeof self !== "undefined" ? self : this);
