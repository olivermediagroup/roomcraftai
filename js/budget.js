/* RoomCraft AI: budget calculator */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var B = (RC.budget = {});

  var COVERAGE = 350, COATS = 2, OPENINGS = 0.15;

  B.unitPrice = function (type, st) {
    var p = (st || store.state).budget.prices[type];
    return p != null && p !== '' && !isNaN(p) ? Number(p) : C.byType[type].price;
  };

  B.compute = function (s) {
    s = s || store.state;
    var b = s.budget, groups = {}, order = [];
    s.items.concat((s.walls || []).filter(function (w) { return !C.byType[w.type].ref; })).forEach(function (it) {
      if (!groups[it.type]) { groups[it.type] = { type: it.type, name: C.byType[it.type].name, cat: C.byType[it.type].cat, qty: 0 }; order.push(it.type); }
      groups[it.type].qty++;
    });
    var lines = order.map(function (t) {
      var g = groups[t]; g.unit = B.unitPrice(t, s); g.total = g.unit * g.qty; return g;
    }).sort(function (a, b2) {
      /* stable catalog order so rows never jump while a price or quantity is being edited */
      return C.items.indexOf(C.byType[a.type]) - C.items.indexOf(C.byType[b2.type]);
    });
    var furniture = lines.reduce(function (a, l) { return a + l.total; }, 0);

    var W = s.room.width / 12, L = s.room.length / 12, H = s.room.height / 12;
    var wallArea = 2 * (W + L) * H * (1 - OPENINGS);
    var gallons = Math.ceil((wallArea * COATS) / COVERAGE);
    var paint = { area: wallArea, gallons: gallons, price: Number(b.paintPrice) || 0, cost: gallons * (Number(b.paintPrice) || 0), on: !!b.incPaint };
    var fdef = C.floorById[s.colors.floor] || C.floors[0];
    var fprice = b.floorPrice != null && b.floorPrice !== '' ? Number(b.floorPrice) : fdef.cost;
    var floor = { area: W * L, price: fprice, cost: W * L * fprice, name: fdef.name, on: !!b.incFloor };
    var finishes = (paint.on ? paint.cost : 0) + (floor.on ? floor.cost : 0);
    var extras = (b.extras || []).reduce(function (a, x) { return a + (Number(x.amount) || 0); }, 0);
    var taxable = furniture + (paint.on ? paint.cost : 0);
    var tax = taxable * (Number(b.tax) || 0) / 100;
    var total = furniture + finishes + extras + tax;
    var target = Number(b.target) || 0;
    return {
      lines: lines, count: s.items.length + (s.walls || []).filter(function (w) { return !C.byType[w.type].ref; }).length, furniture: furniture, paint: paint, floor: floor, finishes: finishes,
      extras: extras, tax: tax, total: total, target: target, remaining: target - total,
      pct: target ? total / target : 0
    };
  };

  function kpi(label, value, sub, cls) {
    return '<div class="kpi ' + (cls || '') + '"><span class="kpi-label">' + label + '</span><strong class="kpi-value">' + value + '</strong>' + (sub ? '<span class="kpi-sub">' + sub + '</span>' : '') + '</div>';
  }

  B.render = function () {
    var s = store.state, r = B.compute(s), b = s.budget;
    var over = r.target && r.remaining < 0;
    document.getElementById('budgetKpis').innerHTML =
      kpi('Furniture and decor', U.money(r.furniture), r.count + ' item' + (r.count === 1 ? '' : 's')) +
      kpi('Finishes', U.money(r.finishes), [r.paint.on ? 'Paint' : '', r.floor.on ? 'Flooring' : ''].filter(Boolean).join(' and ') || 'None included') +
      kpi('Other and tax', U.money(r.extras + r.tax), 'Tax ' + (Number(b.tax) || 0) + '%') +
      kpi('Estimated total', U.money(r.total), r.target ? (over ? U.money(-r.remaining) + ' over target' : U.money(r.remaining) + ' left of ' + U.money(r.target)) : 'No target set', 'kpi-total' + (over ? ' is-over' : ''));

    document.getElementById('furnCount').textContent = r.count + ' placed';
    var tb = document.getElementById('budgetLines');
    if (!r.lines.length) {
      tb.innerHTML = '<tr><td colspan="4" class="empty-row">No furniture yet. Add pieces in the Design view and they will appear here.</td></tr>';
    } else if (tb.getAttribute('data-sig') === r.lines.map(function (l) { return l.type; }).join(',')) {
      /* same rows: update values in place so focus and caret survive while editing */
      r.lines.forEach(function (l) {
        var tr = tb.querySelector('tr[data-type="' + l.type + '"]'), inp = tr.querySelector('[data-price]');
        tr.querySelector('.qty span').textContent = l.qty;
        if (document.activeElement !== inp) inp.value = l.unit;
        inp.parentNode.classList.toggle('is-custom', b.prices[l.type] != null && b.prices[l.type] !== '');
        tr.cells[3].innerHTML = '<strong>' + U.money(l.total) + '</strong>';
      });
      tb.querySelector('.sum-row td.num').innerHTML = '<strong>' + U.money(r.furniture) + '</strong>';
    } else {
      tb.innerHTML = r.lines.map(function (l) {
        var custom = b.prices[l.type] != null && b.prices[l.type] !== '';
        return '<tr data-type="' + l.type + '">' +
          '<td><div class="line-item">' + C.thumb(l.type) + '<span><strong>' + U.esc(l.name) + '</strong><small>' + l.cat + ' ' + C.badge(C.byType[l.type]) + '</small></span></div></td>' +
          '<td class="num"><div class="qty"><button type="button" data-qty="-1" aria-label="Remove one"><svg class="ic"><use href="#i-minus"/></svg></button><span>' + l.qty + '</span><button type="button" data-qty="1" aria-label="Add one"><svg class="ic"><use href="#i-plus"/></svg></button></div></td>' +
          '<td class="num"><label class="price-in' + (custom ? ' is-custom' : '') + '"><span>$</span><input type="number" min="0" step="5" value="' + l.unit + '" data-price aria-label="Unit price for ' + U.esc(l.name) + '"></label></td>' +
          '<td class="num"><strong>' + U.money(l.total) + '</strong></td></tr>';
      }).join('') +
        '<tr class="sum-row"><td colspan="3">Furniture and decor subtotal</td><td class="num"><strong>' + U.money(r.furniture) + '</strong></td></tr>';
    }
    tb.setAttribute('data-sig', r.lines.map(function (l) { return l.type; }).join(','));

    setVal('budgetTarget', b.target);
    setVal('budgetTax', b.tax);
    setVal('paintPrice', b.paintPrice);
    setVal('floorPrice', r.floor.price);
    document.getElementById('incPaint').checked = !!b.incPaint;
    document.getElementById('incFloor').checked = !!b.incFloor;
    document.getElementById('paintCost').textContent = U.money(r.paint.cost);
    document.getElementById('paintCost').classList.toggle('muted', !r.paint.on);
    document.getElementById('paintDetail').textContent = Math.round(r.paint.area) + ' sq ft of wall, ' + COATS + ' coats, about ' + r.paint.gallons + ' gallon' + (r.paint.gallons === 1 ? '' : 's');
    document.getElementById('floorCost').textContent = U.money(r.floor.cost);
    document.getElementById('floorCost').classList.toggle('muted', !r.floor.on);
    document.getElementById('floorDetail').textContent = Math.round(r.floor.area) + ' sq ft of ' + r.floor.name.toLowerCase();

    var ex = document.getElementById('extrasList');
    if (!b.extras.length) ex.innerHTML = '<p class="hint">Add delivery, installation, art, or other costs.</p>';
    else ex.innerHTML = b.extras.map(function (x) {
      return '<div class="extra" data-id="' + x.id + '"><input type="text" value="' + U.esc(x.label) + '" data-f="label" aria-label="Cost label" maxlength="40"><label class="price-in"><span>$</span><input type="number" min="0" step="10" value="' + (Number(x.amount) || 0) + '" data-f="amount" aria-label="Amount"></label><button class="iconbtn sm" data-del aria-label="Remove cost"><svg class="ic"><use href="#i-x"/></svg></button></div>';
    }).join('');
  };

  function setVal(id, v) {
    var el = document.getElementById(id);
    if (document.activeElement !== el) el.value = v == null ? '' : v;
  }

  B.csv = function () {
    var s = store.state, r = B.compute(s), rows = [['Item', 'Category', 'Qty', 'Unit price', 'Subtotal']];
    r.lines.forEach(function (l) { rows.push([l.name + (C.byType[l.type].demo ? ' (demo)' : C.byType[l.type].sku ? ' (' + C.byType[l.type].sku + ')' : ''), l.cat, l.qty, l.unit.toFixed(2), l.total.toFixed(2)]); });
    rows.push([]);
    rows.push(['Furniture and decor', '', '', '', r.furniture.toFixed(2)]);
    if (r.paint.on) rows.push(['Wall paint (' + r.paint.gallons + ' gal)', 'Finishes', r.paint.gallons, r.paint.price.toFixed(2), r.paint.cost.toFixed(2)]);
    if (r.floor.on) rows.push(['Flooring: ' + r.floor.name, 'Finishes', Math.round(r.floor.area) + ' sq ft', r.floor.price.toFixed(2), r.floor.cost.toFixed(2)]);
    s.budget.extras.forEach(function (x) { rows.push([x.label, 'Other', 1, (Number(x.amount) || 0).toFixed(2), (Number(x.amount) || 0).toFixed(2)]); });
    rows.push(['Sales tax', '', '', (Number(s.budget.tax) || 0) + '%', r.tax.toFixed(2)]);
    rows.push(['Estimated total', '', '', '', r.total.toFixed(2)]);
    rows.push(['Budget target', '', '', '', r.target.toFixed(2)]);
    var text = rows.map(function (row) { return row.map(function (c) { c = String(c == null ? '' : c); return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
    U.download(U.slug(s.room.name) + '-budget.csv', text, 'text/csv');
  };

  B.init = function () {
    var tb = document.getElementById('budgetLines');
    tb.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-qty]'); if (!btn) return;
      var type = btn.closest('tr').getAttribute('data-type');
      if (btn.getAttribute('data-qty') === '1') RC.planner.addItem(type);
      else {
        var list = store.state.items.filter(function (it) { return it.type === type; });
        if (list.length) RC.planner.removeItem(list[list.length - 1].id);
      }
    });
    tb.addEventListener('change', function (e) {
      if (!e.target.hasAttribute('data-price')) return;
      var type = e.target.closest('tr').getAttribute('data-type'), v = e.target.value;
      store.update(function (s) {
        if (v === '' || Number(v) === C.byType[type].price) delete s.budget.prices[type];
        else s.budget.prices[type] = Math.max(0, Number(v));
      }, { reason: 'budget' });
    });

    function bindNum(id, key) {
      var el = document.getElementById(id);
      el.addEventListener('change', function () {
        store.update(function (s) { s.budget[key] = el.value === '' ? null : Math.max(0, Number(el.value)); }, { reason: 'budget' });
      });
    }
    bindNum('budgetTarget', 'target'); bindNum('budgetTax', 'tax'); bindNum('paintPrice', 'paintPrice'); bindNum('floorPrice', 'floorPrice');
    ['incPaint', 'incFloor'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function (e) {
        store.update(function (s) { s.budget[id] = e.target.checked; }, { reason: 'budget' });
      });
    });

    document.getElementById('addExtra').addEventListener('click', function () {
      store.update(function (s) { s.budget.extras.push({ id: U.uid('x'), label: 'New cost', amount: 0 }); }, { reason: 'budget' });
      var last = U.$$('#extrasList .extra input[data-f="label"]').pop();
      if (last) { last.focus(); last.select(); }
    });
    var ex = document.getElementById('extrasList');
    ex.addEventListener('change', function (e) {
      var row = e.target.closest('.extra'); if (!row) return;
      var f = e.target.getAttribute('data-f'), id = row.getAttribute('data-id');
      store.update(function (s) {
        s.budget.extras.forEach(function (x) { if (x.id === id) x[f] = f === 'amount' ? Math.max(0, Number(e.target.value) || 0) : e.target.value; });
      }, { reason: 'budget' });
    });
    ex.addEventListener('click', function (e) {
      var del = e.target.closest('[data-del]'); if (!del) return;
      var id = del.closest('.extra').getAttribute('data-id');
      store.update(function (s) { s.budget.extras = s.budget.extras.filter(function (x) { return x.id !== id; }); }, { reason: 'budget' });
    });

    document.getElementById('budgetCsv').addEventListener('click', B.csv);
    document.getElementById('budgetPrint').addEventListener('click', function () { window.print(); });

    store.subscribe(function (s, reason) { if (reason !== 'mood') B.render(); });
    B.render();
  };
})();
