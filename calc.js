/* dreemFRUIT spray app – calculations (same rules as the Instr Calc / Instr Mix tabs, so the phone and the sheet agree).
   Pure functions, no DOM: used by the app and by the test script. */
(function (root) {
  var C = {};
  var r2 = function (x, d) { var f = Math.pow(10, d == null ? 2 : d); return Math.round(x * f) / f; };
  C.r2 = r2;

  /** Water L/ha for one block with one calibration. L/ha = 600 × output ÷ (speed × row width); booms use the swath width. */
  C.water = function (block, cal, override) {
    if (override > 0) return override;
    if (!cal || !cal.out || !cal.speed) return null;
    var w = C.passW(block, cal);
    if (!w) return null;
    return Math.round(600 * cal.out / (cal.speed * w));
  };
  /** Spray pattern of a calibration (Calibrations › Spray pattern). Blank = old rule: a swath width means a full-cover boom, else every row. */
  C.pattern = function (cal) { if (!cal) return ''; if (cal.pattern) return cal.pattern; return cal.swath > 0 ? 'Full cover (boom)' : 'Every row, both sides'; };
  C.nth = function (cal) { var n = cal && Number(cal.nth); return n > 1 ? n : 1; };
  /** Ground the sprayer covers per pass (m): the boom width for full cover, else row width × every nth row (bait every 2nd row = 2 rows). */
  C.passW = function (block, cal) { return C.pattern(cal) === 'Full cover (boom)' ? cal.swath : (block.row ? block.row * C.nth(cal) : null); }; // every nth row and multi-row (n rows per pass) both cover row × n
  /** Wetted strip: L/ha on the sprayed strip itself. */
  C.stripWater = function (block, cal) { return C.pattern(cal) === 'Wetted strip' && cal.swath > 0 && cal.out && cal.speed ? Math.round(600 * cal.out / (cal.speed * cal.swath)) : null; };
  /** TRV strength (concentrate) only for a mistblower spraying every row: not for booms, wetted strips, bait or knapsacks. */
  C.trvOn = function (cal) { if (!cal) return true; if (/boom|bait|knapsack|herbicide/i.test(cal.type || '')) return false; var p = C.pattern(cal); return p === 'Every row, both sides' || p === 'Multi-row (n rows per pass)'; };

  /** One line per block × product. ins = {blocks:[{block, ha, water}], products:[{prod, dose, basis, unit, asApplied, pest}], cal, planned}; L = lists */
  /** Active ingredient name → comparison key (spelling variants in the supermarket lists). */
  var AI_ALIAS = { prothiophos: 'prothiofos', pyrimethanyl: 'pyrimethanil', fludioxanyl: 'fludioxonil', krezoximmethyl: 'kresoximmethyl', lamdacyhalothrin: 'lambdacyhalothrin',
    mercaptothion: 'malathion', pimetrozine: 'pymetrozine', clothianidine: 'clothianidin', acetameprid: 'acetamiprid', chlorphenapyr: 'chlorfenapyr', emamectin: 'emamectinbenzoate',
    pydiflumetofen: 'adepidyn', adipydin: 'adepidyn', mevinfos: 'mevinphos', simizine: 'simazine', glyfpsate: 'glyphosate', ozyzalin: 'oryzalin', metalaxylm: 'mefenoxam',
    haloxyfoprmethylester: 'haloxyfoprmethyl', fluazifoppbutyl: 'fluazifoppbutyl', difenconazole: 'difenoconazole', mefentrifliconazole: 'mefentrifluconazole' };
  C.aiKey = function (s) {
    var k = String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    if (k.indexOf('paraffin') >= 0) return 'paraffinicmineraloil';
    if (k.indexOf('copper') === 0) return 'copper';
    return AI_ALIAS[k] || k;
  };

  /** Dilute volume used for a block: its TRV dilute volume, but never below Settings "Minimum dilute volume" (1 500 L/ha) – too little water
      is not effective. Applies to crops that use TRV (any block of the crop has a TRV); a TRV crop block without a measurement gets the minimum. */
  /** Dilute (L/ha) for a block. Orchards: Tree Row Volume dilute, never below the minimum (crop's own, else Settings).
      Vines (crop model "Vine canopy wall"): canopy-wall dilute from Master Data × the vine sprayer factor of the sprayer used (cal.fs; blank = 1). */
  C.crop = function (b, L) { return b ? (L.crops || []).filter(function (c) { return c.code === b.crop; })[0] : null; };
  C.vine = function (b, L) { var c = C.crop(b, L); return !!b && (b.model === 'Vine canopy wall' || (!!c && c.model === 'Vine canopy wall')); };
  C.dil = function (b, L, cal) {
    if (!b) return null;
    var crop = C.crop(b, L), vine = C.vine(b, L);
    var min = crop && crop.minDil != null ? crop.minDil : vine ? 0 : ((L.settings && L.settings.minDil) || 0);
    var trvCrop = b.dilute || (!vine && (L.blocks || []).some(function (x) { return x.crop === b.crop && x.dilute; }));
    if (!trvCrop) return null;
    var d = Math.max(b.dilute || 0, min) || null;
    if (d && vine && cal) d = Math.round(d * (cal.fs > 0 ? cal.fs : 1) / 10) * 10;
    return d;
  };
  /** Vine canopy-wall dilute before the sprayer factor: 2 × 10 000 × (height − skirt) ÷ row × width factor × density factor × unit rate (Master Data – Farm › Vine Volume Factors). */
  C.vineDil = function (h, skirt, w, row, density, L) {
    var V = L.vine; h = Number(h) - (Number(skirt) || 0); w = Number(w); row = Number(row);
    if (!V || !(h > 0) || !(w > 0) || !(row > 0)) return null;
    var fw = 1; (V.width || []).slice().sort(function (a, b) { return a.from - b.from; }).forEach(function (x) { if (w >= x.from && x.value > 0) fw = x.value; });
    var dd = (V.density || []).filter(function (x) { return x.name === density; })[0], fd = dd && dd.value > 0 ? dd.value : 1;
    var lwa = 2 * 10000 * h / row;
    return { lwa: Math.round(lwa), fw: fw, fd: fd, dilute: Math.round(lwa * fw * fd * (V.i || 0.037) / 10) * 10 };
  };
  /** Sprayer L/ha that gives the middle of the target strength (Settings "Target tank strength from / to", 3–4×) for a dilute volume. */
  C.aimWater = function (dil, L) { var s = L.settings || {}, lo = s.tLo || 3, hi = s.tHi || 4; return dil ? Math.round(dil / ((lo + hi) / 2)) : null; };

  /** Tank strength (×) for one tank over all the instruction's blocks: total dilute water ÷ total sprayed water (weighted by ha).
      Below the 'concentrate above' setting it is ×1 (never weaker than dilute). */
  C.autoX = function (ins, L) {
    var cal = C.calOf(ins, L);
    if (cal && !C.trvOn(cal)) return 1;
    var B = {}; (L.blocks || []).forEach(function (b) { B[b.code] = b; });
    var conc = (L.settings && L.settings.concAbove) || 1.05, d = 0, w = 0;
    (ins.blocks || []).forEach(function (ib) {
      var b = B[ib.block], dl = C.dil(b, L, cal); if (!dl) return;
      var ha = ib.ha > 0 ? ib.ha : b.ha, water = C.water(b, cal, ib.water); if (!water || !ha) return;
      d += dl * ha; w += water * ha;
    });
    if (!w) return 1;
    var x = d / w; return x > conc ? r2(x, 2) : 1;
  };
  /** The strength actually used: the one typed on the instruction, else the automatic one. */
  /* The calibration of an instruction. Issued instructions carry the numbers frozen at issue (ins.frozen) – later updates or tests of the calibration never change them. */
  C.calOf = function (ins, L) {
    var c = (L.cals || []).filter(function (x) { return x.code === ins.cal; })[0], f = ins.frozen || {};
    if (c && Number(f.out) > 0 && (!f.cal || f.cal === ins.cal)) c = Object.assign({}, c, { out: Number(f.out), speed: Number(f.speed) || c.speed, swath: Number(f.swath) || c.swath, pressure: f.pressure || c.pressure, frozen: true });
    return c;
  };
  C.tankX = function (ins, L) { var cal = C.calOf(ins, L); if (cal && !C.trvOn(cal)) return 1; var t = Number(ins.tankX); return t > 0 ? t : C.autoX(ins, L); };

  C.lines = function (ins, L) {
    var cal = C.calOf(ins, L);
    var B = {}; (L.blocks || []).forEach(function (b) { B[b.code] = b; });
    var P = {}; (L.prods || []).forEach(function (p) { P[p.code] = p; });
    var X = C.tankX(ins, L);
    var out = [];
    (ins.blocks || []).forEach(function (ib) {
      var b = B[ib.block]; if (!b) return;
      var ha = ib.ha > 0 ? ib.ha : b.ha;
      var water = C.water(b, cal, ib.water);
      var trv = C.trvOn(cal), dil = trv ? C.dil(b, L, cal) : null, dilRaised = !!dil && (!b.dilute || b.dilute < dil);
      (ins.products || []).forEach(function (ip) {
        var p = P[ip.prod] || { code: ip.prod, name: ip.prod, unit: '' };
        var basis = ip.basis || 'per 100 L water';
        var cf = basis === 'per 100 L water' && !ip.asApplied ? X : 1;
        var need = dil && water ? Math.max(r2(dil / water, 2), 1) : null;
        var wt = water ? Math.round(water * ha) : null;
        var uf = (ip.unit === 'mL' || ip.unit === 'g') ? 0.001 : 1;
        var d = Number(ip.dose) || 0, q = null;
        if (basis === 'per 100 L water') q = wt != null ? d * cf * wt / 100 * uf : null;
        else if (basis === 'per ha') q = d * ha * uf;
        else if (basis === 'per ha wetted strip') q = C.pattern(cal) !== 'Wetted strip' ? d * ha * uf : cal.swath && b.row ? d * ha * cal.swath / (b.row * C.nth(cal)) * uf : null; // full cover = whole ha
        else if (basis === 'per tree') q = b.trees && b.ha ? d * b.trees * ha / b.ha * uf : null;
        else if (basis === '% v/v') q = wt != null ? d / 100 * wt : null;
        if (q != null) q = r2(q, 3);
        var pr = (L.prices || {})[p.code];
        out.push({ block: b.code, crop: b.crop, ha: ha, water: water, stripWater: C.stripWater(b, cal), dilute: dil, dilTrv: b.dilute || null, dilRaised: dilRaised, cf: cf, need: need, pct: need && basis === 'per 100 L water' && !ip.asApplied ? Math.round(cf / need * 100) : null, waterTotal: wt, prod: p.code, name: p.name, unit: p.unit,
          dose: d, basis: basis, doseUnit: ip.unit, dose100: basis === 'per 100 L water' ? r2(d * cf, 1) : null, qty: q,
          price: pr ? pr.price : null, priceSrc: pr ? pr.src : '', cost: pr && q != null ? r2(q * pr.price, 2) : null, pest: ip.pest });
      });
    });
    return out;
  };

  /** Tree row volume: TRV m³/ha = (tree height − skirt height) × canopy width × 10 000 ÷ row width; dilute L/ha = TRV × dilute factor (L/m³), rounded to 10 L. */
  C.trv = function (h, skirt, w, row, factor) {
    h = Number(h); skirt = Number(skirt) || 0; w = Number(w); row = Number(row);
    if (!(h > 0) || !(w > 0) || !(row > 0)) return null;
    var t = Math.round((h - skirt) * w * 10000 / row);
    return { trv: t, dilute: factor > 0 ? Math.round(t * factor / 10) * 10 : null };
  };

  /** Tank mix per product: totals, full tanks, last tank, amount per full / last tank (rounded to the store's jug or scale). */
  C.mix = function (ins, L, lines) {
    var cal = C.calOf(ins, L), tank = cal && cal.tank;
    var s = L.settings || {}, P = {}; (L.prods || []).forEach(function (p) { P[p.code] = p; });
    var water = 0, seen = {};
    lines.forEach(function (l) { if (!seen[l.block] && l.waterTotal) { seen[l.block] = 1; water += l.waterTotal; } });
    var by = {};
    lines.forEach(function (l) { var m = by[l.prod] = by[l.prod] || { prod: l.prod, name: l.name, unit: l.unit, qty: 0, cost: 0, priced: true }; m.qty += l.qty || 0; if (l.cost != null) m.cost += l.cost; else m.priced = false; });
    var full = tank && water ? Math.floor(water / tank) : null, last = tank && water ? Math.round(water - full * tank) : null;
    var rows = Object.keys(by).map(function (k) {
      var m = by[k], p = P[k] || {};
      m.qty = r2(m.qty, 3); m.cost = r2(m.cost, 2);
      m.mix = p.mix || 99; m.ppe = p.ppe || '';
      var step = m.unit === 'L' ? (s.roundL || 10) : (s.roundG || 50);
      var perFull = tank && water ? m.qty / water * tank : null, perLast = tank && water ? m.qty / water * last : null;
      var rnd = function (x) { return x == null ? null : (m.unit === 'L' || m.unit === 'kg') ? Math.round(x * 1000 / step) * step : r2(x, 2); };
      m.perFull = rnd(perFull); m.perLast = rnd(perLast); m.smallUnit = m.unit === 'L' ? 'mL' : m.unit === 'kg' ? 'g' : m.unit;
      return m;
    }).sort(function (a, b) { return a.mix - b.mix; });
    var cost = rows.reduce(function (a, m) { return a + (m.cost || 0); }, 0), ha = 0, seenB = {};
    lines.forEach(function (l) { if (!seenB[l.block]) { seenB[l.block] = 1; ha += l.ha; } });
    return { tank: tank, water: water, full: full, last: last, rows: rows, cost: r2(cost, 2), ha: r2(ha, 3), costHa: ha ? r2(cost / ha, 0) : null };
  };

  /** Pests a product is registered for on the given crops (from Label Rates). */
  C.pestsFor = function (prod, crops, L) {
    var names = {}; (L.pests || []).forEach(function (p) { names[p.id] = p.name; });
    var seen = {}, out = [];
    (L.labels || []).forEach(function (r) {
      if (r.prod !== prod || crops.indexOf(r.crop) < 0 || seen[r.pest]) return;
      seen[r.pest] = 1; out.push({ id: r.pest, name: r.pestName || names[r.pest] || r.pest });
    });
    return out;
  };
  C.label = function (prod, crop, L, basis) {
    var rows = (L.labels || []).filter(function (r) { return r.prod === prod && r.crop === crop && (!basis || r.basis === basis); });
    return rows[0] || null;
  };

  /** Warnings for an instruction: {level:'stop'|'gap'|'warn'|'info', text}. 'stop' blocks Issue; 'gap' blocks only a GLOBALG.A.P. record (costing only is fine). ins.rec = 'Costing only' skips label checks. */
  /* ---- mixing rules (Master Data › Mixing Rules). A rule side matches a product by code, trade name or Mix group (exact),
     or as a whole word in its trade name, Type or active ingredients (e.g. "Oil", "Copper", "Urea", "Insecticide"). ---- */
  C.mixMatch = function (side, p, L) {
    if (!p) return false;
    var s = String(side || '').trim().toLowerCase(); if (!s) return false;
    var groups = String(((L.mix || {}).groups || {})[p.code] || '').toLowerCase().split(/\s*,\s*/).filter(String);
    if (s === String(p.code).toLowerCase() || s === String(p.name || '').toLowerCase() || groups.indexOf(s) >= 0) return true;
    var ais = ((L.actives || {})[p.code] || []).map(function (a) { return a.ai; }).concat([p.ai || '']);
    var re = new RegExp('(^|[^a-z])' + s.replace(/[^a-z0-9 ]/g, '') + '([^a-z]|$)');
    return [p.name, p.type].concat(ais).some(function (t) { return re.test(String(t || '').toLowerCase()); }) || ais.some(function (a) { return a && C.aiKey(a) === C.aiKey(s); });
  };
  C.mixRules = function (L, date) { return ((L.mix || {}).rules || []).filter(function (r) { return (!r.from || !date || r.from <= date) && (!r.to || !date || r.to >= date); }); };
  /** Rules hit by two products: [{rule, p, q}] (each rule once per pair). */
  C.mixPair = function (p, q, L, date) {
    return C.mixRules(L, date).filter(function (r) { return (C.mixMatch(r.a, p, L) && C.mixMatch(r.b, q, L)) || (C.mixMatch(r.b, p, L) && C.mixMatch(r.a, q, L)); });
  };
  /** Rules hit inside one tank: [{r, p, q}]. */
  C.mixHits = function (ins, L) {
    var P = {}; (L.prods || []).forEach(function (p) { P[p.code] = p; });
    var ps = []; (ins.products || []).forEach(function (ip) { var p = P[ip.prod]; if (p && ps.indexOf(p) < 0) ps.push(p); });
    var out = [];
    for (var i = 0; i < ps.length; i++) for (var j = i + 1; j < ps.length; j++) C.mixPair(ps[i], ps[j], L, ins.planned).forEach(function (r) { out.push({ r: r, p: ps[i], q: ps[j] }); });
    return out;
  };
  /** Other sprays on the same blocks closer than a rule's "days apart": [{r, p, q, other, date, blocks, done}]. hist = App.D.instructions. */
  C.mixGaps = function (ins, L, hist) {
    var d0 = ins.planned; if (!d0 || !hist) return [];
    var P = {}; (L.prods || []).forEach(function (p) { P[p.code] = p; });
    var mine = (ins.blocks || []).map(function (b) { return b.block; }), out = [];
    var rules = C.mixRules(L, d0).filter(function (r) { return r.days > 0; }); if (!rules.length) return [];
    var day = function (iso) { return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5; };
    hist.forEach(function (h) {
      if (!h || h['Instruction ID'] === ins.id || ['Done', 'Issued', 'Draft'].indexOf(h.Status) < 0) return;
      var d = String(h['Sprayed date'] || h['Planned date'] || '').slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(d)) return;
      var gap = Math.abs(day(d) - day(d0));
      var bl = (h.blocks || []).map(function (b) { return b.block; }).filter(function (b) { return mine.indexOf(b) >= 0; }); if (!bl.length) return;
      (ins.products || []).forEach(function (ip) {
        var p = P[ip.prod]; if (!p) return;
        (h.products || []).forEach(function (hp) {
          var q = P[hp.prod]; if (!q) return;
          rules.forEach(function (r) {
            if (gap >= r.days) return;
            if (!((C.mixMatch(r.a, p, L) && C.mixMatch(r.b, q, L)) || (C.mixMatch(r.b, p, L) && C.mixMatch(r.a, q, L)))) return;
            out.push({ r: r, p: p, q: q, other: h['Instruction no.'] || h['Instruction ID'], date: d, gap: gap, blocks: bl, status: h.Status });
          });
        });
      });
    });
    return out;
  };

  C.warnings = function (ins, L, lines, stock, today, hist) {
    var W = [], add = function (lv, t) { if (!W.some(function (w) { return w.text === t; })) W.push({ level: lv, text: t }); };
    var cal = C.calOf(ins, L);
    var B = {}; (L.blocks || []).forEach(function (b) { B[b.code] = b; });
    var P = {}; (L.prods || []).forEach(function (p) { P[p.code] = p; });
    if (!cal) add('stop', 'Pick a calibration (sprayer setting).');
    else {
      if (cal.due && today && cal.due < today) add('warn', 'Calibration ' + cal.code + ' test is overdue (due ' + cal.due + ').');
      if (cal.status && cal.status !== 'OK') add('warn', 'Calibration ' + cal.code + ': ' + cal.status + '.');
      (ins.blocks || []).forEach(function (ib) { var b = B[ib.block]; if (b && cal.crops.length && cal.crops.indexOf(b.crop) < 0) add('warn', cal.code + ' is not set up for ' + b.crop + ' (' + b.code + ').'); });
    }
    (ins.products || []).forEach(function (ip) {
      var p = P[ip.prod]; if (!p) { add('stop', ip.prod + ' is not on the Products list.'); return; }
      if (!ip.pest) add('stop', 'Pick the target pest for ' + p.name + '.');
      if (!(Number(ip.dose) > 0)) add('stop', 'Type the dose for ' + p.name + '.');
      if (p.restr) add('warn', p.name + ' – Hortgro list: ' + p.restr);
      var costOnly = p.rec === 'Costing only' || ins.rec === 'Costing only';
      if (p.rec === 'Costing only') add('info', p.name + ' is costing only: costed, not on the spray record.');
      var crops = {}; (ins.blocks || []).forEach(function (ib) { var b = B[ib.block]; if (b) crops[b.crop] = 1; });
      // 'gap' = a problem only for the GLOBALG.A.P. spray record: blocks issuing it there, fine for a costing-only spray
      var onLabel = C.pestsFor(p.code, Object.keys(crops), L);
      if (!costOnly && ip.pest && onLabel.length && !onLabel.some(function (t) { return t.id === ip.pest; }))
        add('gap', p.name + ': target "' + ip.pest + '" is not on its label for ' + Object.keys(crops).join(', ') + ' – it can only go on the costing records (or add it to Label Rates if the label has it).');
      Object.keys(crops).forEach(function (crop) {
        if (costOnly) return;
        var lr = (L.labels || []).filter(function (r) { return r.prod === p.code && r.crop === crop; });
        if (!lr.length) { add('gap', p.name + ' is not registered (not on Label Rates) for ' + crop + ' – it can only go on the costing records.'); return; }
        var same = lr.filter(function (r) { return r.basis === (ip.basis || 'per 100 L water'); });
        if (same.length && same[0].max != null && Number(ip.dose) > same[0].max) add('stop', p.name + ': ' + ip.dose + ' ' + ip.unit + ' ' + ip.basis + ' is over the label maximum of ' + same[0].max + ' ' + same[0].unit + ' for ' + crop + '.');
      });
    });
    // concentrate dose above the label per 100 L
    lines.forEach(function (l) {
      var lr = C.label(l.prod, l.crop, L, 'per 100 L water');
      if (l.dose100 != null && lr && lr.max != null && l.dose100 > lr.max) add('warn', l.name + ' on ' + l.block + ': concentrate dose ' + l.dose100 + ' ' + l.doseUnit + '/100 L (×' + l.cf + ') is above the label ' + lr.max + ' – check the label maximum per ha.');
      if (l.water == null) add('stop', 'No water volume for ' + l.block + ' – the calibration or the block row width is missing.');
      if (l.dilute && l.water && l.water > l.dilute * 1.5) add('warn', l.block + ': ' + l.water + ' L/ha is far above its dilute volume (' + l.dilute + ' L/ha) – run-off.');
    });
    // tree row volume: missing measurement, or blocks in one tank that need different strengths
    var cfs = {}, noTrv = [];
    lines.forEach(function (l) { if (l.basis === 'per 100 L water') cfs[l.cf] = 1; if (!l.dilTrv && l.dilute && noTrv.indexOf(l.block) < 0) noTrv.push(l.block); });
    if (noTrv.length) add('warn', 'No tree row volume (TRV) for ' + noTrv.join(', ') + ' – the minimum dilute volume is used; measure it on the TRV tab.');
    // vines: the sprayer factor comes from the sprayer's kind (Master Data – Farm › Equipment › Sprayer kind)
    (function () { var calV = C.calOf(ins, L), vb = (ins.blocks || []).map(function (ib) { return B[ib.block]; }).filter(function (b) { return b && C.vine(b, L); });
      if (vb.length && calV && !(calV.fs > 0)) add('warn', 'Vine blocks (' + vb.map(function (b) { return b.code; }).join(', ') + '): no vine sprayer factor for ' + (calV.sprayer || 'this sprayer') + ' – 1.00 used. Set its Sprayer kind on Master Data – Farm › Equipment.');
      vb.forEach(function (b) { if (!b.dilute) add('warn', b.code + ': no canopy measurement – measure height, width and leaf density on the TRV tab.'); }); })();
    // minimum dilute volume and target strength (aim 3–4× for good interception)
    var sS = L.settings || {}, tLo = sS.tLo || 3, tHi = sS.tHi || 4, seenM = {};
    lines.forEach(function (l) { if (l.dilRaised && !seenM[l.block]) { seenM[l.block] = 1; add('info', l.block + ': TRV dilute ' + (l.dilTrv ? l.dilTrv + ' L/ha' : 'not measured') + ' – raised to the minimum ' + l.dilute + ' L/ha.'); } });
    var per100 = lines.filter(function (l) { return l.basis === 'per 100 L water' && !(l.cf === 1 && !l.need); });
    if (per100.length) {
      var X = per100[0].cf;
      if (X < tLo || X > tHi) {
        var cal2 = C.calOf(ins, L), tips = [], seenR = {};
        lines.forEach(function (l) {
          var b = B[l.block]; if (!b || !l.dilute || !cal2 || !cal2.out || seenR[b.row]) return; seenR[b.row] = 1;
          var aim = C.aimWater(l.dilute, L), pw = C.passW(b, cal2), sp = aim && pw ? Math.round(600 * cal2.out / (aim * pw) * 10) / 10 : null;
          if (sp) tips.push(b.row + ' m rows: about ' + aim + ' L/ha → ' + sp + ' km/h at ' + cal2.out + ' L/min (or change nozzles/pressure)');
        });
        add('warn', 'Tank strength ×' + X + ' is ' + (X < tLo ? 'below' : 'above') + ' the ' + tLo + '–' + tHi + '× aim. ' + (X < tLo ? 'The sprayer puts out too much water – spray less water per ha. ' : 'The sprayer puts out too little water – spray more water per ha. ') + (tips.length ? 'For ×' + ((tLo + tHi) / 2) + ': ' + tips.join('; ') + '. Use a calibrated setting.' : ''));
      }
    }
    // one tank strength for all blocks: flag blocks that get too little or too much compared with what their TRV needs
    var lo = (L.settings && L.settings.strLo) || 85, hi = (L.settings && L.settings.strHi) || 115, seenB = {};
    lines.forEach(function (l) {
      if (l.pct == null || seenB[l.block]) return; seenB[l.block] = 1;
      if (l.pct < lo) add('red', 'TOO WEAK on ' + l.block + ': tank ×' + l.cf + ' gives ' + l.pct + '% of what its TRV needs (×' + l.need + ') – below the ' + lo + '% limit. Spray it separately or raise the strength.');
      else if (l.pct > hi) add('red', 'TOO STRONG on ' + l.block + ': tank ×' + l.cf + ' gives ' + l.pct + '% of what its TRV needs (×' + l.need + ') – above the ' + hi + '% limit. Spray it separately or lower the strength.');
    });
    // withholding vs harvest
    var planned = ins.planned;
    if (planned) lines.forEach(function (l) {
      var p = P[l.prod], b = B[l.block]; if (!p || !b || !p.days || !b.hFrom) return;
      var safe = addDays(planned, p.days);
      if (planned <= (b.hTo || b.hFrom) && safe > b.hFrom) add('warn', 'WITHHOLDING: ' + p.name + ' needs ' + p.days + ' days – ' + b.code + ' is safe from ' + fmt(safe) + ' but harvest runs ' + fmt(b.hFrom) + '–' + fmt(b.hTo || b.hFrom) + '.');
    });
    // markets / MRL
    var exportM = ['EU', 'UK', 'USA', 'Russia'];
    (ins.products || []).forEach(function (ip) {
      var p = P[ip.prod]; if (!p || p.rec === 'Costing only') return;
      var ais = ((L.actives || {})[p.code] || []).map(function (a) { return a.ai; }).filter(String);
      if (!ais.length && p.ai) ais = p.ai.split(/\s*[+,;\/]\s*/);
      var mk = {}; (ins.blocks || []).forEach(function (ib) { var b = B[ib.block]; (b && b.markets || []).forEach(function (m) { mk[m] = 1; }); });
      var markets = Object.keys(mk).filter(function (m) { return exportM.indexOf(m) >= 0; });
      if (!markets.length) return;
      ais.forEach(function (ai) {
        var row = (L.mrl || []).filter(function (r) { return r.ai.toLowerCase().indexOf(ai.toLowerCase()) >= 0; })[0];
        if (!row) { add('warn', p.name + ' (' + ai + ') is not on the Hortgro MRL list – check MRLs for ' + markets.join(', ') + '.'); return; }
        markets.forEach(function (m) { var v = row[m]; if (!v || v === '-') add('warn', p.name + ' (' + ai + '): no ' + m + ' MRL on the Hortgro list – default 0.01 mg/kg applies; check before export.'); });
      });
    });
    // supermarket lists: strictest of every ticked market and supermarket wins (Banned → stop, Red → red, 25 % → warn, Watch → info)
    var RANK = { 'Banned': 4, 'Red': 3, 'Limit 25% EU MRL': 2, 'Watch': 1 };
    var LV = { 4: 'stop', 3: 'red', 2: 'warn', 1: 'info' };
    var TXT = { 4: 'BANNED', 3: 'RED – only with written derogation', 2: 'residue max 25% of EU MRL', 1: 'watch list' };
    var EXP = ['EU', 'UK', 'USA', 'Russia', 'Other export'];
    (ins.products || []).forEach(function (ip) {
      var p = P[ip.prod]; if (!p || p.rec === 'Costing only') return;
      var ais = ((L.actives || {})[p.code] || []).map(function (a) { return a.ai; }).filter(String);
      if (!ais.length && p.ai) ais = p.ai.split(/\s*[+,;\/]\s*/);
      var keys = ais.map(C.aiKey), hit = {};
      (L.retail || []).forEach(function (r) {
        if (keys.indexOf(C.aiKey(r[0])) < 0) return;
        var rank = RANK[r[4]] || 1;
        (ins.blocks || []).forEach(function (ib) {
          var b = B[ib.block]; if (!b) return;
          var mk = b.markets || [], rt = b.retail || [], applies;
          if (r[2].charAt(0) === '(') applies = r[1] === 'Export' ? mk.some(function (m) { return EXP.indexOf(m) >= 0; }) : mk.indexOf(r[1]) >= 0; // whole market
          else applies = rt.indexOf(r[1] + ': ' + r[2]) >= 0; // only when that supermarket is ticked for the block
          if (!applies) return;
          var who = r[2].charAt(0) === '(' ? r[2].replace(/[()]/g, '') : r[1] + ' ' + r[2] + ' (' + r[3] + ')';
          var k = rank + '|' + who; hit[k] = hit[k] || { rank: rank, who: who, blocks: [] };
          if (hit[k].blocks.indexOf(b.code) < 0) hit[k].blocks.push(b.code);
        });
      });
      var by = {}; Object.keys(hit).forEach(function (k) { var h = hit[k]; (by[h.rank] = by[h.rank] || []).push(h.who + ' → ' + h.blocks.join(', ')); });
      Object.keys(by).sort().reverse().forEach(function (rk) { add(LV[rk], p.name + ' (' + ais.join(' + ') + '): ' + TXT[rk] + ' for ' + by[rk].join('; ') + '.'); });
    });
    // mixing rules: same tank, and too close to another spray on the same block (red flag, does not block issuing)
    var MLV = { 'Do not mix': 'red', 'Jar test first': 'warn', 'Mixing note': 'info' };
    C.mixHits(ins, L).forEach(function (h) {
      var t = h.r.rule === 'Do not mix' ? 'DO NOT MIX: ' : h.r.rule === 'Jar test first' ? 'Jar test first: ' : 'Mixing note: ';
      add(MLV[h.r.rule] || 'warn', t + h.p.name + ' + ' + h.q.name + (h.r.text ? ' – ' + h.r.text : '') + ' (rule ' + h.r.id + ')');
    });
    C.mixGaps(ins, L, hist).forEach(function (g) {
      add(g.status === 'Draft' ? 'warn' : 'red', 'TOO CLOSE: ' + g.p.name + ' and ' + g.q.name + ' must be ' + g.r.days + ' days apart on the same block – ' + g.other + ' (' + (g.status === 'Done' ? 'sprayed' : g.status === 'Issued' ? 'issued for' : 'draft for') + ' ' + fmt(g.date) + ') is ' + g.gap + ' day' + (g.gap === 1 ? '' : 's') + ' away on ' + g.blocks.join(', ') + '.' + (g.r.text ? ' ' + g.r.text : '') + ' (rule ' + g.r.id + ')');
    });
    // stock
    if (stock) {
      var need = {}; lines.forEach(function (l) { need[l.prod] = (need[l.prod] || 0) + (l.qty || 0); });
      Object.keys(need).forEach(function (k) {
        var s = stock.filter(function (x) { return x.code === k; })[0], p = P[k] || { name: k, unit: '' };
        if (!s || s.counted == null) add('info', p.name + ': no stock count yet – stock not checked.');
        else if (s.onHand < need[k]) add('warn', p.name + ': ' + C.r2(need[k], 2) + ' ' + p.unit + ' needed, about ' + C.r2(s.onHand, 2) + ' in stock.');
      });
    }
    return W;
  };
  function addDays(iso, n) { var d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
  function fmt(iso) { return iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : ''; }
  C.addDays = addDays; C.fmt = fmt;

  root.SprayCalc = C;
  if (typeof module !== 'undefined') module.exports = C;
})(typeof window !== 'undefined' ? window : this);
