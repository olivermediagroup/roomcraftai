<?php
/* Design Desk client portal: inviting clients to one home, and the feedback they and the studio leave on it.
   Loaded only by api/index.php. A client is an account with role 'client' that can open only the homes it has
   an access row for. Clients never save homes; they read a trimmed copy and leave feedback here. */
declare(strict_types=1);
if (!defined('RC_API')) { http_response_code(404); exit; }

const RC_FEED_KINDS = ['comment', 'love', 'pass', 'approve', 'changes'];
const RC_FEED_MAX = 4000;

/* a home the signed-in person may open, or a 404 */
function portal_home(array $u, string $id): array {
  $id = home_id($id);
  if (!rc_can_open($u, $id)) rc_fail(404, 'not_found', 'Unknown home.');
  $h = rc_one('SELECT id, name, created_by FROM rc_homes WHERE studio_id = ? AND id = ? AND deleted = 0', [$u['studio_id'], $id]);
  if (!$h) rc_fail(404, 'not_found', 'Save this home first.');
  return $h;
}
/* move a home forward so everyone who can open it picks up the change on their next sync */
function portal_bump(int $studio, string $id): void {
  $seq = rc_next_seq($studio);
  rc_q('UPDATE rc_homes SET seq = ? WHERE studio_id = ? AND id = ?', [$seq, $studio, $id]);
}

/* ---------- what a client is sent ----------
   Only the fields the portal shows. Designer notes, proposals and anything added to a home later stay on the server. */
function portal_client_home(array $data): array {
  $info = is_array($data['info'] ?? null) ? $data['info'] : [];
  $rooms = [];
  foreach ((array)($data['rooms'] ?? []) as $r) {
    if (!is_array($r)) continue;
    $rooms[] = array_intersect_key($r, array_flip(['id', 'room', 'colors', 'items', 'walls', 'budget', 'mood', 'ui']));
  }
  $book = is_array($data['book'] ?? null) ? array_intersect_key($data['book'], array_flip(['title', 'designer'])) : [];
  return [
    'id' => $data['id'] ?? '', 'version' => $data['version'] ?? 3, 'created' => $data['created'] ?? '', 'updated' => $data['updated'] ?? '',
    'info' => array_intersect_key($info, array_flip(['name', 'client', 'address', 'status', 'target'])),
    'active' => $data['active'] ?? '', 'rooms' => $rooms, 'book' => $book,
  ];
}
/* the catalog pieces used in a client's homes, at client price, without trade cost or markup */
function portal_client_library(array $u, array $homes): array {
  $used = [];
  foreach ($homes as $h) foreach ((array)($h['rooms'] ?? []) as $r) foreach (array_merge((array)($r['items'] ?? []), (array)($r['walls'] ?? [])) as $it) {
    $t = is_array($it) ? (string)($it['type'] ?? '') : '';
    if (str_starts_with($t, 'cx_')) $used[substr($t, 3)] = 1;
  }
  $row = rc_one('SELECT data FROM rc_library WHERE studio_id = ?', [$u['studio_id']]);
  $lib = $row ? json_decode($row['data'], true) : [];
  $cats = [];
  foreach ((array)($lib['catalogs'] ?? []) as $c) {
    if (!is_array($c)) continue;
    $items = [];
    foreach ((array)($c['items'] ?? []) as $it) {
      if (!is_array($it) || !isset($used[(string)($it['id'] ?? '')])) continue;
      $price = $it['price'] ?? null;
      if ($price === null || $price === '' || !is_numeric($price)) $price = round((float)($it['cost'] ?? 0) * (1 + (float)($c['markup'] ?? 0) / 100), 2);
      $keep = array_intersect_key($it, array_flip(['id', 'name', 'cat', 'w', 'd', 'h', 'sku', 'url', 'photo', 'model', 'modelName', 'color', 'desc', 'art']));
      $keep['price'] = (float)$price;
      $items[] = $keep;
    }
    if ($items) $cats[] = ['id' => $c['id'] ?? '', 'name' => $c['name'] ?? '', 'brand' => $c['brand'] ?? '', 'on' => true, 'markup' => 0, 'items' => $items];
  }
  return ['palettes' => [], 'catalogs' => $cats, 'demoOn' => ($lib['demoOn'] ?? true) !== false];
}

/* unread feedback and the latest room decisions for each home a person can open, for the Homes screen */
function portal_feedback_summary(array $u, array $ids): array {
  if (!$ids) return [];
  $out = [];
  foreach (array_chunk($ids, 200) as $chunk) {
    $in = implode(',', array_fill(0, count($chunk), '?'));
    $rows = rc_q("SELECT f.home_id, COUNT(*) AS n FROM rc_feedback f LEFT JOIN rc_feedback_seen s ON s.user_id = ? AND s.studio_id = f.studio_id AND s.home_id = f.home_id
      WHERE f.studio_id = ? AND f.home_id IN ($in) AND f.user_id <> ? AND f.id > COALESCE(s.seen, 0) GROUP BY f.home_id", array_merge([$u['id'], $u['studio_id']], $chunk, [$u['id']]))->fetchAll();
    foreach ($rows as $r) $out[$r['home_id']] = ['unread' => (int)$r['n']];
    $rows = rc_q("SELECT f.home_id, f.room_id, f.kind FROM rc_feedback f JOIN (SELECT home_id, room_id, MAX(id) AS id FROM rc_feedback WHERE studio_id = ? AND home_id IN ($in) AND kind IN ('approve', 'changes') GROUP BY home_id, room_id) m ON m.id = f.id",
      array_merge([$u['studio_id']], $chunk))->fetchAll();
    foreach ($rows as $r) { $out[$r['home_id']] = $out[$r['home_id']] ?? ['unread' => 0]; $out[$r['home_id']]['rooms'][$r['room_id']] = $r['kind']; }
  }
  return $out;
}

/* ---------- inviting clients ---------- */
function route_clients(): void {
  $u = rc_need_member();
  $h = portal_home($u, (string)($_GET['id'] ?? ''));
  $people = rc_q("SELECT u.id, u.name, u.email, u.last_login FROM rc_home_access a JOIN rc_users u ON u.id = a.user_id
    WHERE a.studio_id = ? AND a.home_id = ? AND a.role = 'client' AND u.active = 1 ORDER BY u.name", [$u['studio_id'], $h['id']])->fetchAll();
  $inv = rc_q("SELECT id, email, name, expires FROM rc_tokens WHERE studio_id = ? AND kind = 'client' AND home_id = ? AND used IS NULL AND expires > ? ORDER BY created DESC", [$u['studio_id'], $h['id'], time()])->fetchAll();
  rc_json([
    'clients' => array_map(fn($r) => ['id' => (int)$r['id'], 'name' => $r['name'], 'email' => $r['email'], 'last_login' => $r['last_login'] ? (int)$r['last_login'] : null], $people),
    'invites' => array_map(fn($r) => ['id' => substr($r['id'], 0, 12), 'email' => $r['email'], 'name' => $r['name'], 'expires' => (int)$r['expires']], $inv),
    'mail' => rc_mail_on(),
  ]);
}
function route_clients_invite(): void {
  $u = rc_need_member(); $b = rc_body();
  rc_guard([['cinvite:' . $u['id'], 40, 3600]]);
  rc_strike('cinvite:' . $u['id']);
  $h = portal_home($u, (string)($b['id'] ?? ''));
  $email = strtolower(rc_str($b['email'] ?? '', 190));
  $name = rc_str($b['name'] ?? '', 120);
  if (!rc_valid_email($email)) rc_fail(400, 'bad_email', 'Enter a valid email address.');
  $home = rc_one('SELECT name FROM rc_homes WHERE studio_id = ? AND id = ?', [$u['studio_id'], $h['id']]);
  $homeName = $home['name'] !== '' ? $home['name'] : 'your home';
  $existing = rc_one('SELECT id, studio_id, name, role, active FROM rc_users WHERE email = ?', [$email]);
  if ($existing) {
    if ((int)$existing['studio_id'] !== $u['studio_id'] || $existing['role'] !== 'client') rc_fail(409, 'exists', 'That email belongs to a studio account, so it cannot be a client login. Use a different email.');
    rc_q('UPDATE rc_users SET active = 1 WHERE id = ?', [$existing['id']]);
    rc_q('INSERT IGNORE INTO rc_home_access (studio_id, home_id, user_id, role, added, added_by) VALUES (?, ?, ?, ?, ?, ?)', [$u['studio_id'], $h['id'], $existing['id'], 'client', time(), $u['id']]);
    portal_bump($u['studio_id'], $h['id']);
    $sent = portal_mail_client('shared', $email, $existing['name'], portal_app_link(), $u, $homeName);
    rc_json(['added' => true, 'emailed' => $sent]);
  }
  rc_q("UPDATE rc_tokens SET used = ? WHERE kind = 'client' AND studio_id = ? AND home_id = ? AND email = ? AND used IS NULL", [time(), $u['studio_id'], $h['id'], $email]);
  $tok = rc_token();
  rc_q('INSERT INTO rc_tokens (id, kind, studio_id, user_id, email, name, role, created_by, created, expires, home_id) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)', [
    rc_hash('t:' . $tok), 'client', $u['studio_id'], $email, $name, 'client', $u['id'], time(), time() + RC_TOKEN_DAYS * 86400, $h['id'],
  ]);
  $link = rc_link($tok);
  $sent = portal_mail_client('invite', $email, $name, $link, $u, $homeName);
  rc_json(['link' => $link, 'expires' => time() + RC_TOKEN_DAYS * 86400, 'emailed' => $sent]);
}
function route_clients_remove(): void {
  $u = rc_need_member(); $b = rc_body();
  $h = portal_home($u, (string)($b['id'] ?? ''));
  $inv = preg_replace('/[^a-f0-9]/', '', (string)($b['invite'] ?? ''));
  if ($inv !== '') {
    if (strlen($inv) !== 12) rc_fail(400, 'bad_id', 'Unknown invite.');
    rc_q("UPDATE rc_tokens SET used = ? WHERE studio_id = ? AND kind = 'client' AND home_id = ? AND used IS NULL AND id LIKE ?", [time(), $u['studio_id'], $h['id'], $inv . '%']);
    rc_json(['ok' => true]);
  }
  $uid = (int)($b['user_id'] ?? 0);
  rc_q("DELETE FROM rc_home_access WHERE studio_id = ? AND home_id = ? AND user_id = ? AND role = 'client'", [$u['studio_id'], $h['id'], $uid]);
  portal_bump($u['studio_id'], $h['id']);
  rc_json(['ok' => true]);
}
/* the address of the app itself, for a client who already has a login */
function portal_app_link(): string { return preg_replace('/#join=.*$/', '', rc_link('x')) . '#homes'; }
function portal_mail_client(string $kind, string $email, string $name, string $link, array $by, string $homeName): bool {
  if (!rc_mail_on()) return false;
  $studio = rc_one('SELECT name FROM rc_studios WHERE id = ?', [$by['studio_id']]);
  $studio = $studio ? $studio['name'] : 'Design Desk';
  $hi = $name !== '' ? 'Hi ' . $name . ',' : 'Hi,';
  if ($kind === 'invite') {
    [$html, $text] = rc_mail_layout('Your design for ' . $homeName . ' is ready to review', [$hi, $by['name'] . ' at ' . $studio . ' shared the design for ' . $homeName . ' with you. Choose a password to open it. You can look through each room, comment on any piece, and approve rooms or ask for changes.'],
      'Open your design', $link, 'This link works once and expires in ' . RC_TOKEN_DAYS . ' days. After that, sign in with your email and password.');
    return rc_mail($email, $by['name'] . ' shared your design for ' . $homeName, $html, $text);
  }
  [$html, $text] = rc_mail_layout($homeName . ' is ready to review', [$hi, $by['name'] . ' at ' . $studio . ' shared the design for ' . $homeName . ' with you. Sign in with your email and password to see it.'],
    'Open Design Desk', $link, 'Forgot your password? Use "Forgot password" on the sign-in screen.');
  return rc_mail($email, $by['name'] . ' shared ' . $homeName . ' with you', $html, $text);
}
/* called from route_join for a client invite, inside its transaction */
function portal_join_client(array $t, string $name, string $pass): int {
  if (rc_one('SELECT id FROM rc_users WHERE email = ?', [$t['email']])) return 0;
  rc_q('INSERT INTO rc_users (studio_id, email, name, pass, role, created) VALUES (?, ?, ?, ?, ?, ?)', [$t['studio_id'], $t['email'], $name, password_hash($pass, PASSWORD_DEFAULT), 'client', time()]);
  $uid = (int)rc_db()->lastInsertId();
  rc_q('INSERT IGNORE INTO rc_home_access (studio_id, home_id, user_id, role, added, added_by) VALUES (?, ?, ?, ?, ?, ?)', [$t['studio_id'], $t['home_id'], $uid, 'client', time(), $t['created_by']]);
  portal_bump((int)$t['studio_id'], (string)$t['home_id']);
  return $uid;
}

/* ---------- feedback ---------- */
/* how an author shows to the person reading. Only owners see studio names; clients see the studio as the studio. */
function portal_author(array $viewer, array $row, string $studio): string {
  if ((int)$row['user_id'] === (int)$viewer['id']) return 'You';
  $isClient = $row['role'] === 'client';
  if ($viewer['role'] === 'client') return $isClient ? 'Co-reviewer' : $studio;
  if ($isClient) return (string)$row['name'];
  return $viewer['role'] === 'owner' ? (string)$row['name'] : $studio;
}
function route_feedback(): void {
  $u = rc_need_user();
  $h = portal_home($u, (string)($_GET['id'] ?? ''));
  $studio = rc_one('SELECT name FROM rc_studios WHERE id = ?', [$u['studio_id']]);
  $studio = $studio ? $studio['name'] : 'Your designer';
  $rows = rc_q('SELECT f.id, f.room_id, f.target, f.kind, f.body, f.user_id, f.created, f.resolved, u.name, u.role FROM rc_feedback f LEFT JOIN rc_users u ON u.id = f.user_id
    WHERE f.studio_id = ? AND f.home_id = ? ORDER BY f.id LIMIT 3000', [$u['studio_id'], $h['id']])->fetchAll();
  $seen = rc_one('SELECT seen FROM rc_feedback_seen WHERE user_id = ? AND studio_id = ? AND home_id = ?', [$u['id'], $u['studio_id'], $h['id']]);
  rc_json([
    'seen' => $seen ? (int)$seen['seen'] : 0,
    'studio' => $studio,
    'items' => array_map(fn($r) => [
      'id' => (int)$r['id'], 'room' => $r['room_id'], 'target' => $r['target'], 'kind' => $r['kind'], 'body' => $r['body'], 'at' => (int)$r['created'],
      'resolved' => $r['resolved'] ? (int)$r['resolved'] : null, 'mine' => (int)$r['user_id'] === $u['id'], 'client' => ($r['role'] ?? '') === 'client',
      'who' => portal_author($u, ['user_id' => (int)$r['user_id'], 'role' => (string)($r['role'] ?? ''), 'name' => (string)($r['name'] ?? 'Removed account')], $studio),
    ], $rows),
  ]);
}
function route_feedback_add(): void {
  $u = rc_need_user(); $b = rc_body();
  rc_guard([['feed:' . $u['id'], 120, 3600]]);
  rc_strike('feed:' . $u['id']);
  $h = portal_home($u, (string)($b['id'] ?? ''));
  $kind = (string)($b['kind'] ?? '');
  if (!in_array($kind, RC_FEED_KINDS, true)) rc_fail(400, 'bad_kind', 'Unknown feedback.');
  $client = $u['role'] === 'client';
  if (!$client && in_array($kind, ['love', 'pass', 'approve', 'changes'], true)) rc_fail(403, 'not_allowed', 'Only clients can approve rooms or react to the moodboard.');
  $room = rc_str($b['room'] ?? '', 64);
  $target = rc_str($b['target'] ?? '', 90);
  if ($room !== '' && !preg_match('/^[A-Za-z0-9_-]{1,64}$/', $room)) rc_fail(400, 'bad_room', 'Unknown room.');
  if ($target !== '' && !preg_match('/^(piece|mood):[A-Za-z0-9_-]{1,80}$/', $target)) rc_fail(400, 'bad_target', 'Unknown piece.');
  $body = mb_substr(trim((string)($b['body'] ?? '')), 0, RC_FEED_MAX);
  if ($kind === 'comment' && $body === '') rc_fail(400, 'empty', 'Write a comment first.');
  if ($kind === 'love' || $kind === 'pass') {
    /* one reaction per person per card: the new one replaces the old, and "off" just clears it */
    rc_q("DELETE FROM rc_feedback WHERE studio_id = ? AND home_id = ? AND user_id = ? AND target = ? AND kind IN ('love', 'pass')", [$u['studio_id'], $h['id'], $u['id'], $target]);
    if (!empty($b['off'])) rc_json(['ok' => true, 'id' => 0]);
    $body = '';
  }
  rc_q('INSERT INTO rc_feedback (studio_id, home_id, room_id, target, kind, body, user_id, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [$u['studio_id'], $h['id'], $room, $target, $kind, $body, $u['id'], time()]);
  $fid = (int)rc_db()->lastInsertId();
  /* your own feedback counts as read */
  rc_q('INSERT INTO rc_feedback_seen (user_id, studio_id, home_id, seen) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE seen = GREATEST(seen, VALUES(seen))', [$u['id'], $u['studio_id'], $h['id'], $fid]);
  if ($kind !== 'love' && $kind !== 'pass') portal_notify($u, $h, $kind, $body);
  rc_json(['ok' => true, 'id' => $fid]);
}
function route_feedback_resolve(): void {
  $u = rc_need_member(); $b = rc_body();
  $h = portal_home($u, (string)($b['id'] ?? ''));
  rc_q('UPDATE rc_feedback SET resolved = ? WHERE studio_id = ? AND home_id = ? AND id = ?', [empty($b['resolved']) ? null : time(), $u['studio_id'], $h['id'], (int)($b['fid'] ?? 0)]);
  rc_json(['ok' => true]);
}
function route_feedback_seen(): void {
  $u = rc_need_user(); $b = rc_body();
  $h = portal_home($u, (string)($b['id'] ?? ''));
  $last = max(0, (int)($b['last'] ?? 0));
  rc_q('INSERT INTO rc_feedback_seen (user_id, studio_id, home_id, seen) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE seen = GREATEST(seen, VALUES(seen))', [$u['id'], $u['studio_id'], $h['id'], $last]);
  rc_json(['ok' => true]);
}
/* email the other side: a client's note goes to the designer who made the home, the studio's reply goes to the clients.
   At most one email per person per home every 15 minutes, so a burst of comments is one message. */
function portal_notify(array $u, array $h, string $kind, string $body): void {
  if (!rc_mail_on()) return;
  $homeName = $h['name'] !== '' ? $h['name'] : 'a home';
  if ($u['role'] === 'client') $to = rc_q('SELECT id, email, name, role FROM rc_users WHERE id = ? AND active = 1', [(int)$h['created_by']])->fetchAll();
  else $to = rc_q("SELECT u.id, u.email, u.name, u.role FROM rc_home_access a JOIN rc_users u ON u.id = a.user_id WHERE a.studio_id = ? AND a.home_id = ? AND a.role = 'client' AND u.active = 1", [$u['studio_id'], $h['id']])->fetchAll();
  $studio = rc_one('SELECT name FROM rc_studios WHERE id = ?', [$u['studio_id']]);
  $studio = $studio ? $studio['name'] : 'Your designer';
  $what = ['comment' => 'left a comment on', 'approve' => 'approved a room in', 'changes' => 'asked for changes in'][$kind] ?? 'left feedback on';
  foreach ($to as $p) {
    if ((int)$p['id'] === $u['id']) continue;
    $key = 'notify:' . $p['id'] . ':' . $h['id'];
    if (rc_limited($key, 1, 900)) continue;
    rc_strike($key);
    $from = $u['role'] === 'client' ? $u['name'] : $studio;
    $lines = ['Hi ' . $p['name'] . ',', $from . ' ' . $what . ' ' . $homeName . '.'];
    if ($body !== '') $lines[] = '"' . mb_substr($body, 0, 400) . (mb_strlen($body) > 400 ? '...' : '') . '"';
    $link = preg_replace('/#.*$/', '', portal_app_link()) . '#h/' . $h['id'] . '/review';
    [$html, $text] = rc_mail_layout($from . ' ' . $what . ' ' . $homeName, $lines, 'Open the review', $link, 'You get at most one of these emails every 15 minutes for each home.');
    rc_mail($p['email'], $from . ' ' . $what . ' ' . $homeName, $html, $text);
  }
}
