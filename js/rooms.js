/* RoomCraft AI: rooms in the design book. Header switcher, add room dialog, room actions. */
(function () {
  'use strict';
  var RC = (window.RC = window.RC || {});
  var U = RC.U, C = RC.catalog, store = RC.store;
  var R = (RC.rooms = {});
  var pickPreset = 'living';

  function presetName(id) { var p = C.roomPresets.filter(function (x) { return x.id === id; })[0]; return p ? p.name : 'Custom room'; }
  R.presetName = presetName;

  function closeMenu() {
    var m = document.getElementById('roomMenu'), b = document.getElementById('btnRooms');
    if (!m.hidden) { m.hidden = true; b.setAttribute('aria-expanded', 'false'); }
  }

  R.render = function () {
    var s = store.state, rooms = store.rooms();
    document.getElementById('roomBtnName').textContent = s.room.name || 'Untitled room';
    document.getElementById('roomBtnCount').textContent = store.project.info.name;
    document.getElementById('roomMenuHome').textContent = store.project.info.name;
    var grand = 0;
    document.getElementById('roomList').innerHTML = rooms.map(function (r, i) {
      var t = RC.budget.compute(r).total; grand += t;
      var on = r.id === s.id;
      return '<li class="' + (on ? 'is-on' : '') + '"><button class="room-pick" data-room="' + r.id + '" role="menuitemradio" aria-checked="' + on + '">' +
        '<span class="room-sw" style="--w:' + r.colors.wall + ';--f:' + r.colors.floorTone + '"></span>' +
        '<span class="room-txt"><strong>' + U.esc(r.room.name || 'Untitled room') + '</strong><small>' + U.ft(r.room.width) + ' x ' + U.ft(r.room.length) + '  |  ' + r.items.length + ' pieces' + ((r.walls || []).length ? ', ' + r.walls.length + ' on walls' : '') + '</small></span>' +
        '<em>' + U.money(t) + '</em></button>' +
        '<span class="room-ord">' +
        '<button class="iconbtn xs" data-move="-1" data-id="' + r.id + '" aria-label="Move ' + U.esc(r.room.name) + ' up"' + (i === 0 ? ' disabled' : '') + '><svg class="ic"><use href="#i-up"/></svg></button>' +
        '<button class="iconbtn xs" data-move="1" data-id="' + r.id + '" aria-label="Move ' + U.esc(r.room.name) + ' down"' + (i === rooms.length - 1 ? ' disabled' : '') + '><svg class="ic flipv"><use href="#i-up"/></svg></button>' +
        '</span></li>';
    }).join('');
    document.getElementById('roomGrand').textContent = U.money(grand);
    document.getElementById('roomDelete').disabled = rooms.length < 2;
  };

  function renderPresets() {
    document.getElementById('newRoomPresets').innerHTML = C.roomPresets.map(function (p) {
      return '<button type="button" class="chip' + (p.id === pickPreset ? ' is-on' : '') + '" data-np="' + p.id + '">' + p.name + '</button>';
    }).join('');
    var has = RC.assets.hasStarter(pickPreset), row = document.getElementById('newRoomStarterRow');
    row.hidden = !has;
    if (has) document.getElementById('newRoomStarterNote').textContent = RC.assets.starter(pickPreset).note;
    var p = C.roomPresets.filter(function (x) { return x.id === pickPreset; })[0];
    document.getElementById('newRoomSize').textContent = p.w + ' ft x ' + p.l + ' ft to start. You can change it in Room setup.';
  }

  R.openAdd = function (preset) {
    closeMenu();
    pickPreset = preset || 'living';
    var dlg = document.getElementById('dlgRoom'), name = document.getElementById('newRoomName');
    name.value = ''; name.placeholder = presetName(pickPreset);
    document.getElementById('newRoomStarter').checked = true;
    renderPresets();
    dlg.returnValue = '';
    dlg.showModal();
    setTimeout(function () { name.focus(); }, 30);
  };

  function createRoom() {
    var p = C.roomPresets.filter(function (x) { return x.id === pickPreset; })[0];
    var d = store.defaults(), cur = store.state;
    d.room.name = document.getElementById('newRoomName').value.trim() || p.name;
    d.room.preset = p.id; d.room.width = p.w * 12; d.room.length = p.l * 12; d.room.height = cur.room.height;
    d.room.style = cur.room.style;
    d.colors = Object.assign({}, cur.colors);
    d.budget.tax = cur.budget.tax; d.budget.paintPrice = cur.budget.paintPrice;
    var st = RC.assets.hasStarter(p.id) && document.getElementById('newRoomStarter').checked ? RC.assets.starter(p.id) : null;
    if (st) { d.items = st.items; d.walls = st.walls; d.colors = st.colors; d.budget.target = st.target; d.room.style = null; }
    store.addRoom(d);
    RC.app.setView('design');
    U.toast(d.room.name + ' added to ' + store.project.info.name + (st ? ' with a starter layout' : ''));
  }

  R.init = function () {
    var btn = document.getElementById('btnRooms'), menu = document.getElementById('roomMenu');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open));
      if (open) R.render();
    });
    document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) closeMenu(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeMenu(); });
    menu.addEventListener('click', function (e) {
      var mv = e.target.closest('[data-move]');
      if (mv) { e.stopPropagation(); store.moveRoom(mv.getAttribute('data-id'), Number(mv.getAttribute('data-move'))); R.render(); return; }
      var pick = e.target.closest('[data-room]');
      if (pick) { closeMenu(); store.switchRoom(pick.getAttribute('data-room')); return; }
      var a = e.target.closest('[data-raction]'); if (!a) return;
      var act = a.getAttribute('data-raction');
      if (act === 'add') R.openAdd();
      if (act === 'dup') { closeMenu(); var r = store.duplicateRoom(); U.toast(r.room.name + ' created'); }
      if (act === 'del') {
        closeMenu();
        var nm = store.state.room.name || 'this room';
        U.confirm('Delete ' + nm + '?', 'This removes the room, its furniture, wall pieces, moodboard, and budget from this home. Export the home first if you might want it back.', 'Delete room').then(function (ok) {
          if (ok && store.deleteRoom(store.state.id)) U.toast(nm + ' deleted');
        });
      }
      if (act === 'book') { closeMenu(); RC.app.setView('book'); }
      if (act === 'home-details') { closeMenu(); RC.homes.openDetails(); }
      if (act === 'homes') { closeMenu(); RC.app.setView('homes'); }
      if (act === 'new-home') { closeMenu(); RC.homes.openNew(); }
    });
    document.getElementById('newRoomPresets').addEventListener('click', function (e) {
      var b = e.target.closest('[data-np]'); if (!b) return;
      var name = document.getElementById('newRoomName'), wasDefault = !name.value.trim();
      pickPreset = b.getAttribute('data-np');
      if (wasDefault) name.placeholder = presetName(pickPreset);
      renderPresets();
    });
    document.getElementById('dlgRoom').addEventListener('close', function () {
      if (document.getElementById('dlgRoom').returnValue === 'ok') createRoom();
    });
    store.subscribe(function (s, reason) { if (reason !== 'mood') R.render(); });
    R.render();
  };
})();
