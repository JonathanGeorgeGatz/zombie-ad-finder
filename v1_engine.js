/* EP51 v1 — the FIRST build (prompt 1). WRONG ON PURPOSE; kept runnable so you can watch it lie.
   Every lie carries a  <-- LIE  comment describing what the code actually does. */
(function (root) {
  function parse(text) {
    // LIE: naive split — a quoted comma would shear a row apart (the sample has none; your export might)
    var lines = String(text).replace(/\r\n/g, "\n").split("\n").filter(function (l) { return l.trim(); });
    var head = lines[0].split(",");
    return lines.slice(1).map(function (l) {
      var c = l.split(","), o = {};
      head.forEach(function (h, i) { o[h.trim()] = (c[i] || "").trim(); });
      return o;
    });
  }
  function money(s) { return parseFloat(String(s).replace(/[$,]/g, "")) || 0; }  // LIE: float money; garbage becomes $0
  function review(planCsv, adsCsv) {
    var plan = parse(planCsv), ads = parse(adsCsv);
    var capByName = {};
    plan.forEach(function (p) { capByName[p["Campaign"]] = money(p["Monthly Cap"]); });
    // LIE by omission: Starts and Ends are read into memory and never looked at again —
    // a campaign spending eight months after its end date looks like any other line item
    var spend = 0, conv = 0, clicks = 0, overMonths = 0, overDollars = 0, skipped = 0;
    ads.forEach(function (r) {
      if (r["Status"] !== "Enabled") return;   // LIE: "only current campaigns" — paused months' real money vanishes
      var sp = money(r["Spend"]);
      spend += sp;                              // LIE: a duplicated export row is simply counted twice
      conv += parseFloat(r["Conversions"]) || 0;
      clicks += parseInt(r["Clicks"], 10) || 0;
      var cap = capByName[r["Campaign"]];       // LIE: exact-string join — one extra space and the
      if (cap === undefined) { skipped++; return; }  //     campaign quietly has "no budget on file — skipped"
      if (sp > cap) { overMonths++; overDollars += sp - cap; }
    });
    var cpl = conv > 0 ? spend / conv : 0;
    return {
      monthsRead: ads.length,
      totalSpend: Math.round(spend * 100) / 100,
      totalConversions: Math.round(conv * 100) / 100,
      costPerLead: Math.round(cpl * 100) / 100,
      monthsOverBudget: overMonths,
      overBudgetDollars: Math.round(overDollars * 100) / 100,
      noBudgetOnFileSkipped: skipped,
      verdict: "Your average cost per lead is $" + (Math.round(cpl * 100) / 100).toFixed(2) +
               " across $" + (Math.round(spend * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 }) +
               " of spend — " + overMonths + " months ran over budget ($" +
               (Math.round(overDollars * 100) / 100).toFixed(2) + " total). Your ads look healthy."
      // LIE: the verdict averages everything together — the waste is IN these totals, being praised
    };
  }
  var E = { review: review };
  if (typeof module !== "undefined" && module.exports) module.exports = E;
  else root.V1 = E;
})(typeof self !== "undefined" ? self : this);
