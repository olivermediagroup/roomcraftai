/* Design Desk: proposals and invoices, built from the budget of the rooms you pick.
   A draft follows the live budget. Once it is marked sent, accepted, or paid, its numbers are frozen in doc.snap,
   so later design changes never alter a document the client already has.
   doc.markup and doc.snap.markupTotal are internal: they never appear on the printed page. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var P = (RC.proposals = {});
  var current = null, homeId = null;

  var STATUS = { proposal: ['Draft', 'Sent', 'Accepted', 'Declined'], invoice: ['Draft', 'Sent', 'Paid', 'Void'] };
  var TERMS = 'Prices are held until the date shown on this proposal. Work and orders begin once this proposal is signed and the deposit is received.\n' +
    'Items are ordered on your behalf after approval. Custom and special orders cannot be canceled or returned once placed.\n' +
    'Lead times are set by each manufacturer and can change. Changes to the design after signing may change the price and will be confirmed in writing first.';

  function el(id) { return document.getElementById(id); }
  function cents(v) { return Math.round(((Number(v) || 0) + 1e-9) * 100) / 100; }
  function num(v, max) { v = Number(v); return isNaN(v) ? 0 : U.clamp(v, 0, max == null ? 1e9 : max); }
  function m2(v) { return U.money(v, true); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function plusDays(isoDay, n) { var d = new Date(isoDay + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); }
  function longDate(s) { var d = new Date(s + 'T12:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }); }
  function lines(t) { return U.esc(String(t || '').trim()).replace(/\n/g, '<br>'); }
  function icon(id) { return '<svg class="ic"><use href="#' + id + '"/></svg>'; }
  function title(d) { return (d.kind === 'invoice' ? 'Invoice ' : 'Proposal ') + d.number; }

  function docs() { return store.project.docs; }
  function byId(id) { return docs().filter(function (d) { return d.id === id; })[0] || null; }
  function isView() { return el('app').getAttribute('data-view') === 'proposals'; }
  P.docs = docs;

  /* ---------- studio details, shared by every home ---------- */
  function studio() {
    return Object.assign({ name: (store.project && store.project.book.designer) || 'Design Desk Interior Design Studio', address: '', phone: '', email: '', website: '', license: '', payment: '', terms: TERMS,
      deposit: 50, validDays: 30, dueDays: 14, nextProposal: 1001, nextInvoice: 1001, logo: '' }, store.library.studio || {});
  }
  P.studio = studio;
  function saveStudio(patch) {
    store.library.studio = Object.assign(studio(), patch, { updated: new Date().toISOString() });
    return store.saveLibrary();
  }
  /* the next free number: also skips numbers already used in this home */
  function takeNumber(kind) {
    var key = kind === 'invoice' ? 'nextInvoice' : 'nextProposal', pre = kind === 'invoice' ? 'INV-' : 'P-', n = Math.max(1, Math.floor(num(studio()[key])) || 1);
    while (docs().some(function (d) { return d.number === pre + n; })) n++;
    var patch = {}; patch[key] = n + 1; saveStudio(patch);
    return pre + n;
  }

  /* ---------- money ---------- */
  /* one room priced for the client: every line is rounded to the cent, so the printed lines always add up */
  function priceRoom(s, markup) {
    var r = RC.budget.compute(s), k = 1 + num(markup, 500) / 100, out = [], base = 0, marked = 0, taxable = 0;
    function add(group, name, sub, qty, unit, total, raw, tax) {
      out.push({ group: group, name: name, sub: sub, qty: qty, unit: unit, total: total });
      base += raw; marked += total; if (tax) taxable += total;
    }
    r.lines.forEach(function (l) {
      var d = C.byType[l.type], unit = cents(l.unit * k);
      add('Furniture and decor', l.name, [d.brand, d.sku].filter(Boolean).join(', ') || l.cat, l.qty, unit, cents(unit * l.qty), cents(l.unit) * l.qty, true);
    });
    if (r.paint.on && r.paint.cost) { var pu = cents(r.paint.price * k); add('Finishes', 'Wall paint', C.paintName(s.colors.wall) + ', priced per gallon', r.paint.gallons, pu, cents(pu * r.paint.gallons), r.paint.cost, true); }
    if (r.floor.on && r.floor.cost) {
      var fu = cents(r.floor.price * k), sq = Math.round(r.floor.area);
      add('Finishes', r.floor.name + ' flooring', 'Installed, priced per square foot', sq, fu, cents(fu * sq), cents(cents(r.floor.price) * sq), false);
    }
    (s.budget.extras || []).forEach(function (x) { var a = cents(x.amount); if (a) add('Services and other costs', x.label || 'Other cost', '', 1, a, a, a, false); });
    var rate = num(s.budget.tax, 100), sub = cents(marked);
    return { id: s.id, name: s.room.name || 'Untitled room', meta: RC.rooms.presetName(s.room.preset) + ', ' + U.ft(s.room.width) + ' x ' + U.ft(s.room.length), lines: out,
      subtotal: sub, taxRate: rate, tax: cents(taxable * rate / 100), markupTotal: cents(marked - base) };
  }

  /* everything on the page, from the live budget */
  function build(doc) {
    var rooms = store.project.rooms.filter(function (s) { return doc.rooms.indexOf(s.id) > -1; });
    var priced = rooms.map(function (s) { return priceRoom(s, doc.markup); });
    var sub = cents(priced.reduce(function (a, r) { return a + r.subtotal; }, 0));
    var fee = cents(doc.feeType === 'percent' ? sub * num(doc.fee, 100) / 100 : num(doc.fee));
    /* rooms share one sales tax rate in nearly every home; with a mix, the fee uses the highest */
    var rate = priced.reduce(function (a, r) { return Math.max(a, r.taxRate); }, 0);
    var feeTax = doc.feeTax ? cents(fee * rate / 100) : 0;
    var tax = cents(priced.reduce(function (a, r) { return a + r.tax; }, 0) + feeTax), total = cents(sub + fee + tax);
    var deposit = doc.kind === 'proposal' ? cents(total * num(doc.deposit, 100) / 100) : 0;
    var rates = priced.map(function (r) { return r.taxRate; }).filter(function (v, i, a) { return a.indexOf(v) === i; });
    return { rooms: priced, subtotal: sub, fee: fee, tax: tax, taxLabel: rates.length === 1 ? 'Sales tax (' + rates[0] + '%)' : 'Sales tax', total: total, deposit: deposit, balance: cents(total - deposit),
      markupTotal: cents(priced.reduce(function (a, r) { return a + r.markupTotal; }, 0)) };
  }
  P.build = build;

  function frozenStudio() { var s = studio(); return { name: s.name, address: s.address, phone: s.phone, email: s.email, website: s.website, license: s.license, payment: s.payment }; }
  function planCopy(s) { return JSON.parse(JSON.stringify({ id: s.id, room: s.room, colors: s.colors, items: s.items, walls: s.walls || [] })); }
  function freeze(doc) {
    var snap = build(doc);
    snap.studio = frozenStudio();
    if (doc.plans) snap.plans = store.project.rooms.filter(function (s) { return doc.rooms.indexOf(s.id) > -1; }).map(planCopy);
    return snap;
  }
  /* the numbers to show: frozen, or live for a draft. Deposit and balance invoices carry their own amount. */
  function data(doc) { return doc.snap || build(doc); }
  function amount(doc) { return doc.basis === 'deposit' || doc.basis === 'balance' ? doc.amount : data(doc).total; }
  P.amount = amount;
  function locked(doc) { return doc.status !== 'Draft'; }
  function billed(proposalId) { return docs().filter(function (d) { return d.kind === 'invoice' && d.from === proposalId && d.status !== 'Void'; }); }

  /* ---------- making documents ---------- */
  function baseDoc(kind) {
    var i = store.project.info, st = studio(), today = iso(new Date());
    return { id: U.uid('dc'), kind: kind, number: takeNumber(kind), status: 'Draft', created: new Date().toISOString(), date: today, until: plusDays(today, num(kind === 'invoice' ? st.dueDays : st.validDays, 3650)),
      client: i.client, address: i.address, contact: i.contact, project: i.name };
  }
  function addDoc(d) { store.updateDocs(function (list) { list.unshift(d); }); current = d.id; P.render(); return d; }

  P.create = function (kind) {
    var st = studio(), rooms = store.project.rooms, filled = rooms.filter(function (s) { return RC.budget.compute(s).count; });
    var d = Object.assign(baseDoc(kind), { rooms: (filled.length ? filled : rooms).map(function (s) { return s.id; }), markup: 0, feeLabel: 'Design fee', fee: 0, feeType: 'flat', feeTax: false, detail: 'items', note: '' });
    if (kind === 'proposal') Object.assign(d, { deposit: num(st.deposit, 100), balanceTerms: 'Due before delivery and installation', plans: true, terms: st.terms });
    else d.basis = 'full';
    addDoc(d);
    U.toast(title(d) + ' created from the budget');
    return d;
  };

  function setStatus(d, status) {
    store.updateDocs(function () {
      if (status === 'Draft') { d.snap = null; d.paid = null; }
      else if (!d.snap && (!d.basis || d.basis === 'full')) d.snap = freeze(d);
      if (status === 'Paid' && !d.paid) d.paid = iso(new Date());
      if (status !== 'Paid') d.paid = null;
      d.status = status;
    });
  }

  /* bill a proposal: the deposit first, then whatever is left */
  P.invoiceFrom = function (prop, basis) {
    var prior = billed(prop.id);
    if (basis === 'deposit' && prior.some(function (d) { return d.basis === 'deposit'; })) { U.toast('The deposit on ' + prop.number + ' is already invoiced', 'warn'); return Promise.resolve(null); }
    var ready = prop.status === 'Accepted' ? Promise.resolve(true) :
      U.confirm('Mark ' + prop.number + ' as accepted?', 'An invoice needs an accepted proposal. Its prices will be locked, so later budget changes will not alter it.', 'Accept and invoice');
    return ready.then(function (ok) {
      if (!ok) return null;
      if (prop.status !== 'Accepted') setStatus(prop, 'Accepted');
      var s = prop.snap, sum = cents(prior.reduce(function (a, d) { return a + d.amount; }, 0)), left = cents(s.total - sum);
      var amt = basis === 'deposit' ? Math.min(s.deposit, left) : left;
      if (amt <= 0) { P.render(); U.toast(basis === 'deposit' ? 'This proposal has no deposit to invoice' : prop.number + ' is already invoiced in full', 'warn'); return null; }
      var d = Object.assign(baseDoc('invoice'), { client: prop.client, address: prop.address, contact: prop.contact, project: prop.project, basis: basis, from: prop.id, fromNumber: prop.number, fromDate: prop.date,
        proposalTotal: s.total, depositPct: prop.deposit, amount: amt, rooms: [], note: '',
        prior: basis === 'balance' ? prior.map(function (x) { return { number: x.number, date: x.date, amount: x.amount, label: x.basis === 'deposit' ? 'Deposit' : 'Earlier invoice' }; }).reverse() : [] });
      addDoc(d);
      U.toast(title(d) + ' created for ' + m2(amt));
      return d;
    });
  };

  function duplicate(d) {
    var n = JSON.parse(JSON.stringify(d)), b = baseDoc(d.kind);
    ['id', 'number', 'status', 'created', 'date', 'until'].forEach(function (k) { n[k] = b[k]; });
    n.snap = null; n.paid = null;
    n.rooms = n.rooms.filter(function (id) { return store.project.rooms.some(function (s) { return s.id === id; }); });
    addDoc(n); U.toast('Copied to ' + title(n) + ', using current budget prices');
  }

  function remove(d) {
    if (d.kind === 'proposal' && billed(d.id).length) { U.toast('Void or delete the invoices for ' + d.number + ' first', 'warn'); return; }
    U.confirm('Delete ' + title(d) + '?', 'This removes it from this home for good.' + (d.status !== 'Draft' ? ' The client may already have a copy.' : ''), 'Delete').then(function (ok) {
      if (!ok) return;
      store.updateDocs(function (list) { list.splice(list.indexOf(d), 1); });
      current = null; P.render(); U.toast('Deleted');
    });
  }

  /* ---------- the printed page ---------- */
  function planFigure(s) {
    /* a frozen copy can hold a catalog piece that was deleted since: leave that piece off the drawing */
    var ok = function (it) { return !!C.byType[it.type]; };
    try { return '<figure class="dp-plan">' + RC.book.planSvg(Object.assign({}, s, { id: 'dp' + s.id, items: s.items.filter(ok), walls: (s.walls || []).filter(ok) })) + '</figure>'; } catch (e) { return ''; }
  }
  function roomSection(r, doc, plan) {
    var items = doc.detail !== 'rooms', groups = [];
    r.lines.forEach(function (l) { if (groups.indexOf(l.group) < 0) groups.push(l.group); });
    var cols = items ? 4 : 2;
    var body = groups.map(function (g) {
      return '<tr class="dp-group"><th colspan="' + cols + '" scope="colgroup">' + g + '</th></tr>' + r.lines.filter(function (l) { return l.group === g; }).map(function (l) {
        return '<tr><td>' + U.esc(l.name) + (l.sub ? '<small>' + U.esc(l.sub) + '</small>' : '') + '</td><td class="num">' + l.qty.toLocaleString('en-US') + '</td>' + (items ? '<td class="num">' + m2(l.unit) + '</td><td class="num">' + m2(l.total) + '</td>' : '') + '</tr>';
      }).join('');
    }).join('') || '<tr><td colspan="' + cols + '">Nothing in this room\'s budget yet.</td></tr>';
    return '<section class="dp-room"><div class="dp-room-head"><div><h2>' + U.esc(r.name) + '</h2><p>' + U.esc(r.meta) + '</p></div><strong>' + m2(r.subtotal) + '</strong></div>' + plan +
      '<table class="dp-table"><thead><tr><th>Item</th><th class="num">Qty</th>' + (items ? '<th class="num">Price</th><th class="num">Amount</th>' : '') + '</tr></thead><tbody>' + body + '</tbody></table></section>';
  }
  function row(label, value, cls) { return '<div class="' + (cls || '') + '"><dt>' + label + '</dt><dd>' + value + '</dd></div>'; }

  function page(doc) {
    var inv = doc.kind === 'invoice', part = doc.basis === 'deposit' || doc.basis === 'balance', st = Object.assign(studio(), doc.snap ? doc.snap.studio : {}), x = part ? null : data(doc);
    var contact = [st.phone, st.email, st.website].filter(Boolean).map(U.esc).join('  |  ');
    var h = '<article class="doc-page"><header class="dp-head"><img class="dp-logo" src="' + U.esc(st.logo || 'assets/logo.png') + '" alt="' + U.esc(st.name) + '">' +
      '<div class="dp-from"><strong>' + U.esc(st.name) + '</strong>' + (st.address ? '<span>' + lines(st.address) + '</span>' : '') + (contact ? '<span>' + contact + '</span>' : '') + (st.license ? '<span>' + U.esc(st.license) + '</span>' : '') + '</div></header>';
    h += '<div class="dp-title"><h1>' + (inv ? 'Invoice' : 'Design proposal') + '</h1>' + (inv && doc.status === 'Paid' ? '<span class="dp-stamp">Paid ' + longDate(doc.paid) + '</span>' : inv && doc.status === 'Void' ? '<span class="dp-stamp is-void">Void</span>' : '') + '</div>';
    h += '<div class="dp-meta"><div><h3>' + (inv ? 'Bill to' : 'Prepared for') + '</h3><p><strong>' + (U.esc(doc.client) || 'Client name') + '</strong>' + (doc.address ? '<br>' + U.esc(doc.address) : '') + (doc.contact ? '<br>' + U.esc(doc.contact) : '') + '</p></div>' +
      '<div><h3>Project</h3><p>' + U.esc(doc.project) + '</p></div>' +
      '<dl>' + row(inv ? 'Invoice' : 'Proposal', U.esc(doc.number)) + row('Date', longDate(doc.date)) + (doc.until ? row(inv ? 'Due' : 'Valid until', longDate(doc.until)) : '') + '</dl></div>';
    if (doc.note) h += '<p class="dp-note">' + lines(doc.note) + '</p>';

    if (part) {
      h += '<table class="dp-table dp-bill"><thead><tr><th>Description</th><th class="num">Amount</th></tr></thead><tbody>';
      if (doc.basis === 'deposit') h += '<tr><td>Deposit on proposal ' + U.esc(doc.fromNumber) + '<small>' + doc.depositPct + '% of ' + m2(doc.proposalTotal) + ', sales tax included</small></td><td class="num">' + m2(doc.amount) + '</td></tr>';
      else h += '<tr><td>Proposal ' + U.esc(doc.fromNumber) + ', ' + longDate(doc.fromDate) + '<small>Full project total, sales tax included</small></td><td class="num">' + m2(doc.proposalTotal) + '</td></tr>' +
        doc.prior.map(function (p) { return '<tr><td>Less: ' + p.label.toLowerCase() + ', invoice ' + U.esc(p.number) + '<small>' + longDate(p.date) + '</small></td><td class="num">-' + m2(p.amount) + '</td></tr>'; }).join('');
      h += '</tbody></table><dl class="dp-totals">' + row(doc.status === 'Paid' ? 'Amount paid' : 'Amount due', m2(doc.amount), 'is-total') + '</dl>';
    } else {
      var plans = doc.plans ? (doc.snap ? doc.snap.plans || [] : store.project.rooms) : [];
      h += x.rooms.map(function (r) { var s = plans.filter(function (q) { return q.id === r.id; })[0]; return roomSection(r, doc, s ? planFigure(s) : ''); }).join('') || '<p class="dp-empty">Pick at least one room to include.</p>';
      h += '<section class="dp-sum">' + (x.rooms.length > 1 || x.fee ? '<h3>Summary</h3>' : '') + '<dl class="dp-totals">' + (x.rooms.length > 1 ? x.rooms.map(function (r) { return row(U.esc(r.name), m2(r.subtotal)); }).join('') : row('Subtotal', m2(x.subtotal))) +
        (x.fee ? row(U.esc(doc.feeLabel || 'Design fee'), m2(x.fee)) : '') + (x.tax ? row(x.taxLabel, m2(x.tax)) : '') + row(inv ? (doc.status === 'Paid' ? 'Amount paid' : 'Amount due') : 'Project total', m2(x.total), 'is-total') + '</dl></section>';
      if (!inv && x.deposit) h += '<section class="dp-sched"><h3>Payment schedule</h3><table class="dp-table"><tbody><tr><td>Deposit, ' + num(doc.deposit, 100) + '%<small>Due on signing</small></td><td class="num">' + m2(x.deposit) + '</td></tr>' +
        (x.balance > 0 ? '<tr><td>Balance<small>' + U.esc(doc.balanceTerms) + '</small></td><td class="num">' + m2(x.balance) + '</td></tr>' : '') + '</tbody></table></section>';
    }
    if (st.payment && doc.status !== 'Paid') h += '<section class="dp-text"><h3>How to pay</h3><p>' + lines(st.payment) + '</p></section>';
    if (!inv && doc.terms) h += '<section class="dp-text"><h3>Terms</h3><p>' + lines(doc.terms) + '</p></section>';
    if (!inv) h += '<section class="dp-sign"><h3>Acceptance</h3><p>By signing, you accept this proposal, its total of ' + m2(x.total) + ', and its terms' + (x.deposit ? ', and agree to pay the deposit of ' + m2(x.deposit) : '') + '.</p>' +
      '<div class="dp-sign-grid">' + ['Client signature', 'Date', 'Printed name', '', 'For ' + U.esc(st.name), 'Date'].map(function (t) { return t ? '<div><i></i><span>' + t + '</span></div>' : '<div class="is-blank"></div>'; }).join('') + '</div></section>';
    return h + '</article>';
  }
  P.page = page;

  /* ---------- screen ---------- */
  function renderList() {
    var list = docs();
    el('docList').innerHTML = list.length ? list.map(function (d) {
      return '<button type="button" class="doc-item' + (d.id === current ? ' is-on' : '') + '" data-doc="' + U.esc(d.id) + '" aria-pressed="' + (d.id === current) + '"><span><strong>' + U.esc(title(d)) + '</strong><small>' +
        (d.basis === 'deposit' ? 'Deposit on ' + U.esc(d.fromNumber) : d.basis === 'balance' ? 'Balance on ' + U.esc(d.fromNumber) : longDate(d.date)) + '</small></span><span class="doc-item-r"><b>' + m2(amount(d)) + '</b><i class="pill xs doc-st ds-' + U.slug(d.status) + '">' + d.status + '</i></span></button>';
    }).join('') : '';
  }
  function field(label, key, d, type, attrs) {
    return '<label class="field"><span>' + label + '</span><input type="' + (type || 'text') + '" data-f="' + key + '" value="' + U.esc(d[key]) + '" ' + (attrs || '') + '></label>';
  }
  function check(label, key, d) { return '<label class="check"><input type="checkbox" data-f="' + key + '"' + (d[key] ? ' checked' : '') + '> ' + label + '</label>'; }

  function renderForm(d) {
    var inv = d.kind === 'invoice', part = d.basis === 'deposit' || d.basis === 'balance', lock = locked(d);
    var h = '<div class="card doc-acts"><label class="field"><span>Status</span><select data-status>' + STATUS[d.kind].map(function (s) { return '<option' + (s === d.status ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></label>' +
      '<p class="hint">' + (lock ? 'Locked. These numbers will not change when the budget does.' + (inv && part ? '' : ' Set it back to Draft to edit.') : part ? 'The amount comes from the accepted proposal.' : 'A draft follows the budget. Marking it sent locks the numbers.') + '</p>';
    if (!inv) h += '<div class="doc-btns"><button type="button" class="btn btn-sm" data-act="deposit">' + icon('i-wallet') + 'Invoice deposit</button><button type="button" class="btn btn-sm" data-act="balance">' + icon('i-wallet') + 'Invoice balance</button></div>';
    h += '<div class="doc-btns">' + (part ? '' : '<button type="button" class="btn btn-sm" data-act="dup">' + icon('i-copy') + 'Copy as new draft</button>') + '<button type="button" class="btn btn-sm danger-text" data-act="del">' + icon('i-trash') + 'Delete</button></div></div>';
    h += '<fieldset class="doc-fields"' + (lock ? ' disabled' : '') + '>';
    if (!part) {
      h += '<div class="card"><div class="card-head"><h3>Rooms</h3></div><div class="doc-rooms">' + store.project.rooms.map(function (s) {
        return '<label class="check"><input type="checkbox" data-room="' + U.esc(s.id) + '"' + (d.rooms.indexOf(s.id) > -1 ? ' checked' : '') + '> <span>' + U.esc(s.room.name || 'Untitled room') + '</span></label>';
      }).join('') + '</div></div>';
      h += '<div class="card"><div class="card-head"><h3>Pricing</h3></div>' + field('Extra markup (%)', 'markup', d, 'number', 'min="0" max="500" step="0.5" inputmode="decimal"') +
        '<p class="hint" id="docMarkupNote"></p>' +
        '<div class="doc-2">' + field('Fee name', 'feeLabel', d, 'text', 'maxlength="60"') + field('Fee', 'fee', d, 'number', 'min="0" step="any" inputmode="decimal"') + '</div>' +
        '<label class="field"><span>Fee is</span><select data-f="feeType"><option value="flat"' + (d.feeType === 'flat' ? ' selected' : '') + '>A flat amount ($)</option><option value="percent"' + (d.feeType === 'percent' ? ' selected' : '') + '>A percent of the rooms (%)</option></select></label>' +
        check('Charge sales tax on the fee', 'feeTax', d) +
        '<label class="field doc-gap"><span>Client sees</span><select data-f="detail"><option value="items"' + (d.detail !== 'rooms' ? ' selected' : '') + '>A price for every item</option><option value="rooms"' + (d.detail === 'rooms' ? ' selected' : '') + '>Items listed, one total per room</option></select></label>' +
        (inv ? '' : check('Show floor plans', 'plans', d)) + '</div>';
      if (!inv) h += '<div class="card"><div class="card-head"><h3>Deposit and terms</h3></div>' + field('Deposit (%)', 'deposit', d, 'number', 'min="0" max="100" step="1" inputmode="decimal"') + field('Balance is due', 'balanceTerms', d, 'text', 'maxlength="100"') +
        '<label class="field"><span>Terms</span><textarea rows="7" data-f="terms" maxlength="6000">' + U.esc(d.terms) + '</textarea></label></div>';
    }
    h += '<div class="card"><div class="card-head"><h3>Details</h3></div><div class="doc-2">' + field('Number', 'number', d, 'text', 'maxlength="30"') + field('Date', 'date', d, 'date') + '</div>' + field(inv ? 'Due date' : 'Valid until', 'until', d, 'date') +
      field('Client', 'client', d, 'text', 'maxlength="80"') + field('Address', 'address', d, 'text', 'maxlength="160"') + field('Contact', 'contact', d, 'text', 'maxlength="120"') + field('Project', 'project', d, 'text', 'maxlength="80"') +
      '<label class="field"><span>' + (inv ? 'Note' : 'Introduction') + '</span><textarea rows="4" data-f="note" maxlength="3000" placeholder="Optional">' + U.esc(d.note) + '</textarea></label></div></fieldset>';
    el('docForm').innerHTML = h;
  }

  function renderPage(d) {
    el('docPage').innerHTML = page(d);
    var note = el('docMarkupNote');
    if (note) note.textContent = 'Added on top of the client prices in the budget, which already include any catalog markup. ' + (d.markup > 0 ? 'Adds ' + m2(data(d).markupTotal) + ' here. ' : '') + 'The client never sees this figure.';
    var warn = [], part = d.basis === 'deposit' || d.basis === 'balance';
    if (!store.library.studio || !(studio().address || studio().phone || studio().email)) warn.push('Add your business address and contact info in Studio details.');
    if (!d.client) warn.push('Add the client name.');
    if (!part && !locked(d) && store.project.rooms.some(function (s) { return d.rooms.indexOf(s.id) > -1 && s.items.concat(s.walls || []).some(function (it) { var t = C.byType[it.type]; return t && t.demo && !t.ref; }); }))
      warn.push('This includes demo pieces with made-up prices. Set real prices in the budget before you send it.');
    el('docWarn').hidden = !warn.length;
    el('docWarn').innerHTML = '<ul>' + warn.map(function (w) { return '<li>' + w + '</li>'; }).join('') + '</ul>';
  }

  function refresh() { var d = byId(current); renderList(); if (d) renderPage(d); }
  P.render = function () {
    if (homeId !== store.project.id) { homeId = store.project.id; current = null; }
    var d = byId(current) || docs()[0] || null;
    current = d ? d.id : null;
    el('docEmpty').hidden = !!d; el('docGrid').hidden = !d; el('docPrint').disabled = !d;
    renderList();
    if (d) { renderForm(d); renderPage(d); } else { el('docPage').innerHTML = ''; el('docForm').innerHTML = ''; }
  };
  P.open = function (kind) { RC.app.setView('proposals'); if (kind) P.create(kind); };

  /* the browser names the PDF after the page title */
  P.print = function () {
    var d = byId(current); if (!d) return;
    renderPage(d);
    var was = document.title;
    document.title = [title(d), d.client || d.project].filter(Boolean).join(', ').replace(/[\\/:*?"<>|]+/g, ' ');
    window.addEventListener('afterprint', function done() { window.removeEventListener('afterprint', done); document.title = was; });
    setTimeout(function () { window.print(); }, 60);
  };

  /* ---------- studio details dialog ---------- */
  var SF = ['name', 'address', 'phone', 'email', 'website', 'license', 'payment', 'terms', 'deposit', 'validDays', 'dueDays', 'nextProposal', 'nextInvoice'];
  var NUMF = { deposit: 100, validDays: 3650, dueDays: 3650, nextProposal: 1e8, nextInvoice: 1e8 };
  var logo = '';
  function showLogo() { el('stLogoImg').src = logo || 'assets/logo.png'; el('stLogoClear').hidden = !logo; }
  function openStudio() {
    var s = studio();
    SF.forEach(function (k) { el('st_' + k).value = s[k]; });
    logo = s.logo; showLogo();
    var dlg = el('dlgStudio'); dlg.returnValue = ''; dlg.showModal();
  }
  /* logos are kept small and inside the library, so every designer's documents carry the same one */
  function readLogo(file) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function () {
      var k = Math.min(1, 720 / (img.naturalWidth || 720), 360 / (img.naturalHeight || 360)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round((img.naturalWidth || 720) * k)); c.height = Math.max(1, Math.round((img.naturalHeight || 360) * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      logo = c.toDataURL('image/png'); URL.revokeObjectURL(url); showLogo();
    };
    img.onerror = function () { URL.revokeObjectURL(url); U.toast('That file is not an image this browser can read', 'warn'); };
    img.src = url;
  }

  P.init = function () {
    el('docNewProposal').addEventListener('click', function () { P.create('proposal'); });
    el('docNewInvoice').addEventListener('click', function () { P.create('invoice'); });
    el('docEmptyNew').addEventListener('click', function () { P.create('proposal'); });
    el('docBack').addEventListener('click', function () { RC.app.setView('budget'); });
    el('docPrint').addEventListener('click', P.print);
    el('docStudio').addEventListener('click', openStudio);
    el('budgetProposal').addEventListener('click', function () { P.open(docs().length ? null : 'proposal'); });
    el('docList').addEventListener('click', function (e) { var b = e.target.closest('[data-doc]'); if (b) { current = b.getAttribute('data-doc'); P.render(); } });

    var form = el('docForm');
    function edit(e) {
      var d = byId(current), t = e.target, f = t.getAttribute('data-f'), room = t.getAttribute('data-room');
      if (!d || locked(d) || (!f && !room)) return;
      var caps = { markup: 500, deposit: 100, fee: d.feeType === 'percent' ? 100 : null };
      store.updateDocs(function () {
        if (room) d.rooms = store.project.rooms.map(function (s) { return s.id; }).filter(function (id) { return id === room ? t.checked : d.rooms.indexOf(id) > -1; });
        else if (t.type === 'checkbox') d[f] = t.checked;
        else if (f in caps) d[f] = num(t.value, caps[f]);
        else d[f] = t.value;
        if (f === 'feeType' && t.value === 'percent') d.fee = num(d.fee, 100);
      });
      if (f === 'feeType') form.querySelector('[data-f="fee"]').value = d.fee;
    }
    form.addEventListener('input', edit);
    form.addEventListener('change', function (e) {
      var d = byId(current); if (!d) return;
      if (!e.target.hasAttribute('data-status')) {
        /* a typed number outside the range shows the value that was used */
        if (e.target.type === 'number') e.target.value = d[e.target.getAttribute('data-f')];
        return;
      }
      var next = e.target.value;
      if (next === 'Draft' && d.kind === 'proposal' && billed(d.id).length) { U.toast('This proposal has invoices, so it stays locked. Copy it as a new draft instead.', 'warn'); P.render(); return; }
      if (next === 'Draft' && d.snap) {
        U.confirm('Set ' + title(d) + ' back to draft?', 'It will follow the current budget again, so its prices may change from what the client has.', 'Back to draft').then(function (ok) { if (ok) setStatus(d, 'Draft'); P.render(); });
        return;
      }
      setStatus(d, next); P.render();
    });
    form.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'), d = byId(current); if (!b || !d) return;
      var a = b.getAttribute('data-act');
      if (a === 'deposit' || a === 'balance') P.invoiceFrom(d, a);
      if (a === 'dup') duplicate(d);
      if (a === 'del') remove(d);
    });

    el('stLogoFile').addEventListener('change', function (e) { if (e.target.files[0]) readLogo(e.target.files[0]); e.target.value = ''; });
    el('stLogoClear').addEventListener('click', function () { logo = ''; showLogo(); });
    el('dlgStudio').addEventListener('close', function () {
      if (el('dlgStudio').returnValue !== 'ok') return;
      var patch = { logo: logo };
      SF.forEach(function (k) { var v = el('st_' + k).value.trim(); patch[k] = k in NUMF ? Math.floor(num(v, NUMF[k])) : v; });
      saveStudio(patch); P.render(); U.toast('Studio details saved');
    });

    store.subscribe(function (s, reason) { if (!isView()) return; if (reason === 'docs') refresh(); else if (reason !== 'mood') P.render(); });
    window.addEventListener('beforeprint', function () { if (isView()) refresh(); });
  };
})();
