<?php
/* Design Desk server API. One entry point: api/?r=<route>
   Nothing but health, sign-in and join links works without a session. Every home, library and photo
   request is scoped to the signed-in person's studio, and homes further to the ones that person may open:
   owners see every home, designers see homes they created or were given, clients only homes they are invited to. */
declare(strict_types=1);
define('RC_API', 1);
require __DIR__ . '/core.php';
require __DIR__ . '/portal.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header('Cache-Control: no-store');
header('X-Frame-Options: DENY');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
/* some web servers and firewalls refuse PUT and DELETE, so the app sends POST and names the real method in a header */
if ($method === 'POST' && in_array($_SERVER['HTTP_X_RC_METHOD'] ?? '', ['PUT', 'DELETE'], true)) $method = $_SERVER['HTTP_X_RC_METHOD'];
$route = trim((string)($_GET['r'] ?? ''), '/');

/* cross-site forms cannot set custom headers, so every change must carry this one */
if ($method !== 'GET' && $method !== 'HEAD' && ($_SERVER['HTTP_X_RC'] ?? '') !== '1') rc_fail(403, 'bad_origin', 'Request refused.');

try {
  switch ("$method $route") {
    case 'GET health': route_health(); break;
    case 'POST setup': route_setup(); break;
    case 'POST login': route_login(); break;
    case 'POST logout': rc_end_session(); rc_json(['ok' => true]); break;
    case 'GET me': route_me(); break;
    case 'POST password': route_password(); break;
    case 'GET team': route_team(); break;
    case 'POST invite': route_invite(); break;
    case 'POST invite/revoke': route_invite_revoke(); break;
    case 'POST team/reset-link': route_reset_link(); break;
    case 'POST team/remove': route_team_remove(); break;
    case 'POST team/role': route_team_role(); break;
    case 'POST forgot': route_forgot(); break;
    case 'GET join': route_join_info(); break;
    case 'POST join': route_join(); break;
    case 'GET sync': route_sync(); break;
    case 'PUT home': route_home_put(); break;
    case 'DELETE home': route_home_delete(); break;
    case 'GET home/access': route_home_access(); break;
    case 'POST home/access': route_home_access_set(); break;
    case 'PUT library': route_library_put(); break;
    case 'POST media/missing': route_media_missing(); break;
    case 'PUT media': route_media_put(); break;
    case 'GET media': route_media_get(); break;
    case 'GET clients': route_clients(); break;
    case 'POST clients/invite': route_clients_invite(); break;
    case 'POST clients/remove': route_clients_remove(); break;
    case 'GET feedback': route_feedback(); break;
    case 'POST feedback': route_feedback_add(); break;
    case 'POST feedback/resolve': route_feedback_resolve(); break;
    case 'POST feedback/seen': route_feedback_seen(); break;
    default: rc_fail(404, 'not_found', 'Unknown request.');
  }
} catch (Throwable $e) {
  error_log('Design Desk API: ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
  rc_fail(500, 'server_error', 'Something went wrong on the server.');
}

/* ---------- accounts ---------- */
function route_health(): void {
  $users = (int)rc_q('SELECT COUNT(*) FROM rc_users')->fetchColumn();
  rc_key();
  rc_json(['ok' => true, 'needs_setup' => $users === 0, 'mail' => rc_mail_on()]);
}

/* the very first account: only while the server has no users, and only with the setup code from .env */
function route_setup(): void {
  $b = rc_body();
  rc_guard([['setup:' . rc_ip(), 10, 900]]);
  $code = rc_cfg('RC_SETUP_CODE');
  if ((int)rc_q('SELECT COUNT(*) FROM rc_users')->fetchColumn() > 0) rc_fail(409, 'already_setup', 'This server already has an owner. Sign in instead.');
  if ($code === '' || !hash_equals($code, rc_str($b['code'] ?? '', 200))) { rc_strike('setup:' . rc_ip()); rc_fail(403, 'bad_code', 'That setup code is not right.'); }
  $email = strtolower(rc_str($b['email'] ?? '', 190));
  $name = rc_str($b['name'] ?? '', 120);
  $studio = rc_str($b['studio'] ?? '', 120) ?: 'My studio';
  $pass = (string)($b['password'] ?? '');
  if (!rc_valid_email($email)) rc_fail(400, 'bad_email', 'Enter a valid email address.');
  if ($name === '') rc_fail(400, 'bad_name', 'Enter your name.');
  rc_check_password($pass);
  $db = rc_db(); $db->beginTransaction();
  rc_q('INSERT INTO rc_studios (name, seq, created) VALUES (?, 0, ?)', [$studio, time()]);
  $sid = (int)$db->lastInsertId();
  rc_q('INSERT INTO rc_users (studio_id, email, name, pass, role, created) VALUES (?, ?, ?, ?, ?, ?)', [$sid, $email, $name, password_hash($pass, PASSWORD_DEFAULT), 'owner', time()]);
  $uid = (int)$db->lastInsertId();
  $db->commit();
  rc_clear('setup:' . rc_ip());
  rc_start_session(['id' => $uid]);
  route_me_for($uid);
}

function route_login(): void {
  $b = rc_body();
  $email = strtolower(rc_str($b['email'] ?? '', 190));
  $pass = (string)($b['password'] ?? '');
  $ipKey = 'login-ip:' . rc_ip(); $emKey = 'login-em:' . $email;
  rc_guard([[$ipKey, 30, 900], [$emKey, 6, 900]]);
  $u = $email !== '' ? rc_one('SELECT * FROM rc_users WHERE email = ?', [$email]) : null;
  /* same work and same answer whether or not the email exists */
  $ok = password_verify($pass, $u ? $u['pass'] : '$2y$10$.6XeHc2iqmG9dQ/nwWQ1UeXtj5RBDhPaLSOG3/k4E3.XNw7pYwfPy');
  if (!$u || !$ok || !(int)$u['active']) {
    rc_strike($ipKey); rc_strike($emKey);
    rc_fail(401, 'bad_login', 'That email and password do not match.');
  }
  if (password_needs_rehash($u['pass'], PASSWORD_DEFAULT)) rc_q('UPDATE rc_users SET pass = ? WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), $u['id']]);
  rc_clear($emKey);
  rc_start_session($u);
  route_me_for((int)$u['id']);
}

function route_me(): void { $u = rc_user(); if (!$u) rc_json(['user' => null]); route_me_for($u['id']); }
function route_me_for(int $uid): void {
  $u = rc_one('SELECT u.*, s.name AS studio_name FROM rc_users u JOIN rc_studios s ON s.id = u.studio_id WHERE u.id = ?', [$uid]);
  rc_json(['user' => rc_public_user($u), 'studio' => ['id' => (int)$u['studio_id'], 'name' => $u['studio_name']]]);
}

function route_password(): void {
  $u = rc_need_user(); $b = rc_body();
  $key = 'pw:' . $u['id'];
  rc_guard([[$key, 6, 900]]);
  $row = rc_one('SELECT pass FROM rc_users WHERE id = ?', [$u['id']]);
  if (!password_verify((string)($b['current'] ?? ''), $row['pass'])) { rc_strike($key); rc_fail(403, 'bad_password', 'Your current password is not right.'); }
  $new = (string)($b['password'] ?? '');
  rc_check_password($new);
  rc_q('UPDATE rc_users SET pass = ? WHERE id = ?', [password_hash($new, PASSWORD_DEFAULT), $u['id']]);
  /* sign out everywhere else */
  $tok = $_COOKIE[RC_COOKIE] ?? '';
  rc_q('DELETE FROM rc_sessions WHERE user_id = ? AND id <> ?', [$u['id'], rc_hash('s:' . $tok)]);
  rc_clear($key);
  rc_json(['ok' => true]);
}

/* ---------- team: invites and sign-in links (shown on screen until email is set up) ---------- */
function route_team(): void {
  $u = rc_need_owner();
  $users = rc_q("SELECT id, email, name, role, active, created, last_login FROM rc_users WHERE studio_id = ? AND role IN ('owner', 'designer') ORDER BY created", [$u['studio_id']])->fetchAll();
  $inv = rc_q("SELECT id, kind, email, name, role, created, expires FROM rc_tokens WHERE studio_id = ? AND kind = 'invite' AND used IS NULL AND expires > ? ORDER BY created DESC", [$u['studio_id'], time()])->fetchAll();
  rc_json([
    'users' => array_map(fn($r) => ['id' => (int)$r['id'], 'email' => $r['email'], 'name' => $r['name'], 'role' => $r['role'], 'active' => (bool)$r['active'], 'last_login' => $r['last_login'] ? (int)$r['last_login'] : null], $users),
    'invites' => array_map(fn($r) => ['id' => substr($r['id'], 0, 12), 'email' => $r['email'], 'name' => $r['name'], 'expires' => (int)$r['expires']], $inv),
  ]);
}
function make_token(string $kind, array $by, array $fields): string {
  $tok = rc_token();
  rc_q('INSERT INTO rc_tokens (id, kind, studio_id, user_id, email, name, role, created_by, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
    rc_hash('t:' . $tok), $kind, $by['studio_id'], $fields['user_id'] ?? null, $fields['email'] ?? '', $fields['name'] ?? '', 'designer', $by['id'], time(), time() + RC_TOKEN_DAYS * 86400,
  ]);
  return $tok;
}
function route_invite(): void {
  $u = rc_need_owner(); $b = rc_body();
  rc_guard([['invite:' . $u['id'], 40, 3600]]);
  rc_strike('invite:' . $u['id']);
  $email = strtolower(rc_str($b['email'] ?? '', 190));
  $name = rc_str($b['name'] ?? '', 120);
  if (!rc_valid_email($email)) rc_fail(400, 'bad_email', 'Enter a valid email address.');
  if (rc_one('SELECT id FROM rc_users WHERE email = ?', [$email])) rc_fail(409, 'exists', 'Someone already has an account with that email.');
  rc_q("UPDATE rc_tokens SET used = ? WHERE kind = 'invite' AND studio_id = ? AND email = ? AND used IS NULL", [time(), $u['studio_id'], $email]);
  $tok = make_token('invite', $u, ['email' => $email, 'name' => $name]);
  $link = rc_link($tok);
  $sent = mail_link('invite', $email, $name, $link, $u);
  rc_json(['link' => $link, 'expires' => time() + RC_TOKEN_DAYS * 86400, 'emailed' => $sent]);
}
function route_invite_revoke(): void {
  $u = rc_need_owner(); $b = rc_body();
  $id = preg_replace('/[^a-f0-9]/', '', (string)($b['id'] ?? ''));
  if (strlen($id) !== 12) rc_fail(400, 'bad_id', 'Unknown invite.');
  rc_q("UPDATE rc_tokens SET used = ? WHERE studio_id = ? AND kind = 'invite' AND used IS NULL AND id LIKE ?", [time(), $u['studio_id'], $id . '%']);
  rc_json(['ok' => true]);
}
function route_reset_link(): void {
  $u = rc_need_owner(); $b = rc_body();
  $target = rc_one('SELECT id, email, name FROM rc_users WHERE id = ? AND studio_id = ?', [(int)($b['user_id'] ?? 0), $u['studio_id']]);
  if (!$target) rc_fail(404, 'not_found', 'That person is not on your team.');
  rc_q("UPDATE rc_tokens SET used = ? WHERE kind = 'reset' AND user_id = ? AND used IS NULL", [time(), $target['id']]);
  $tok = make_token('reset', $u, ['user_id' => (int)$target['id'], 'email' => $target['email'], 'name' => $target['name']]);
  $link = rc_link($tok);
  $sent = mail_link('reset', $target['email'], $target['name'], $link, $u);
  rc_json(['link' => $link, 'expires' => time() + RC_TOKEN_DAYS * 86400, 'emailed' => $sent]);
}

/* the email that carries an invite or a sign-in link. Returns whether it was sent. */
function mail_link(string $kind, string $email, string $name, string $link, array $by): bool {
  if (!rc_mail_on()) return false;
  $studio = rc_one('SELECT name FROM rc_studios WHERE id = ?', [$by['studio_id']]);
  $studio = $studio ? $studio['name'] : 'Design Desk';
  $hi = $name !== '' ? 'Hi ' . $name . ',' : 'Hi,';
  if ($kind === 'invite') {
    [$html, $text] = rc_mail_layout('Join ' . $studio . ' on Design Desk', [$hi, $by['name'] . ' invited you to design with ' . $studio . ' on Design Desk. Choose a password to finish setting up your account.'],
      'Accept the invite', $link, 'This link works once and expires in ' . RC_TOKEN_DAYS . ' days. If you were not expecting it, you can ignore this email.');
    return rc_mail($email, $by['name'] . ' invited you to ' . $studio . ' on Design Desk', $html, $text);
  }
  $self = (int)$by['id'] === (int)(rc_one('SELECT id FROM rc_users WHERE email = ?', [$email])['id'] ?? 0);
  [$html, $text] = rc_mail_layout('Set a new password', [$hi, $self ? 'Someone asked to reset the password for your Design Desk account. Use the button below to choose a new one.' : $by['name'] . ' sent you a sign-in link for ' . $studio . ' on Design Desk. Use it to choose a new password.'],
    'Choose a new password', $link, 'This link works once and expires in ' . RC_TOKEN_DAYS . ' days. If you did not ask for it, ignore this email and your password stays the same.');
  return rc_mail($email, 'Your Design Desk sign-in link', $html, $text);
}

/* forgot password: the answer is the same whether or not the email has an account */
function route_forgot(): void {
  $b = rc_body();
  if (!rc_mail_on()) rc_fail(503, 'no_mail', 'Email is not set up yet. Ask your studio owner for a sign-in link.');
  $email = strtolower(rc_str($b['email'] ?? '', 190));
  if (!rc_valid_email($email)) rc_fail(400, 'bad_email', 'Enter a valid email address.');
  rc_guard([['forgot-ip:' . rc_ip(), 10, 3600], ['forgot-em:' . $email, 3, 3600]]);
  rc_strike('forgot-ip:' . rc_ip()); rc_strike('forgot-em:' . $email);
  $u = rc_one("SELECT id, studio_id, email, name, role FROM rc_users WHERE email = ? AND active = 1", [$email]);
  if ($u) {
    rc_q("UPDATE rc_tokens SET used = ? WHERE kind = 'reset' AND user_id = ? AND used IS NULL", [time(), $u['id']]);
    $tok = make_token('reset', ['id' => (int)$u['id'], 'studio_id' => (int)$u['studio_id']], ['user_id' => (int)$u['id'], 'email' => $u['email'], 'name' => $u['name']]);
    mail_link('reset', $u['email'], $u['name'], rc_link($tok), ['id' => (int)$u['id'], 'studio_id' => (int)$u['studio_id'], 'name' => $u['name']]);
  }
  rc_json(['ok' => true]);
}
function route_team_remove(): void {
  $u = rc_need_owner(); $b = rc_body();
  $id = (int)($b['user_id'] ?? 0);
  if ($id === $u['id']) rc_fail(400, 'self', 'You cannot remove yourself.');
  $t = rc_one('SELECT id FROM rc_users WHERE id = ? AND studio_id = ?', [$id, $u['studio_id']]);
  if (!$t) rc_fail(404, 'not_found', 'That person is not on your team.');
  rc_q('UPDATE rc_users SET active = 0 WHERE id = ?', [$id]);
  rc_q('DELETE FROM rc_sessions WHERE user_id = ?', [$id]);
  rc_json(['ok' => true]);
}

/* owners can promote designers and step down, but a studio always keeps at least one active owner */
function route_team_role(): void {
  $u = rc_need_owner(); $b = rc_body();
  $id = (int)($b['user_id'] ?? 0);
  $role = (string)($b['role'] ?? '');
  if (!in_array($role, ['owner', 'designer'], true)) rc_fail(400, 'bad_role', 'Unknown role.');
  $db = rc_db(); $db->beginTransaction();
  $t = rc_one('SELECT id, role, active FROM rc_users WHERE id = ? AND studio_id = ? FOR UPDATE', [$id, $u['studio_id']]);
  if (!$t || !(int)$t['active']) { $db->rollBack(); rc_fail(404, 'not_found', 'That person is not on your team.'); }
  if ($t['role'] === 'owner' && $role === 'designer') {
    $owners = (int)rc_q("SELECT COUNT(*) FROM rc_users WHERE studio_id = ? AND role = 'owner' AND active = 1 FOR UPDATE", [$u['studio_id']])->fetchColumn();
    if ($owners < 2) { $db->rollBack(); rc_fail(409, 'last_owner', 'Make someone else an owner first. A studio always needs at least one owner.'); }
  }
  rc_q('UPDATE rc_users SET role = ? WHERE id = ?', [$role, $id]);
  $db->commit();
  rc_json(['ok' => true, 'self' => $id === $u['id']]);
}

function find_token(string $tok): ?array {
  if (strlen($tok) < 30 || strlen($tok) > 100) return null;
  $t = rc_one('SELECT * FROM rc_tokens WHERE id = ?', [rc_hash('t:' . $tok)]);
  if (!$t || $t['used'] !== null || (int)$t['expires'] < time()) return null;
  return $t;
}
function route_join_info(): void {
  rc_guard([['join:' . rc_ip(), 30, 900]]);
  $t = find_token((string)($_GET['t'] ?? ''));
  if (!$t) { rc_strike('join:' . rc_ip()); rc_fail(404, 'bad_link', 'This link has expired or was already used. Ask for a new one.'); }
  $studio = rc_one('SELECT name FROM rc_studios WHERE id = ?', [$t['studio_id']]);
  $home = $t['kind'] === 'client' ? rc_one('SELECT name FROM rc_homes WHERE studio_id = ? AND id = ? AND deleted = 0', [$t['studio_id'], $t['home_id']]) : null;
  rc_json(['kind' => $t['kind'], 'email' => $t['email'], 'name' => $t['name'], 'studio' => $studio ? $studio['name'] : '', 'home' => $home ? $home['name'] : '']);
}
function route_join(): void {
  $b = rc_body();
  rc_guard([['join:' . rc_ip(), 30, 900]]);
  $t = find_token((string)($b['t'] ?? ''));
  if (!$t) { rc_strike('join:' . rc_ip()); rc_fail(404, 'bad_link', 'This link has expired or was already used. Ask for a new one.'); }
  $pass = (string)($b['password'] ?? '');
  rc_check_password($pass);
  $db = rc_db(); $db->beginTransaction();
  $claimed = rc_q('UPDATE rc_tokens SET used = ? WHERE id = ? AND used IS NULL', [time(), $t['id']])->rowCount();
  if (!$claimed) { $db->rollBack(); rc_fail(404, 'bad_link', 'This link was already used.'); }
  if ($t['kind'] === 'client') {
    $name = rc_str($b['name'] ?? '', 120) ?: $t['name'];
    if ($name === '') { $db->rollBack(); rc_fail(400, 'bad_name', 'Enter your name.'); }
    $uid = portal_join_client($t, $name, $pass);
    if (!$uid) { $db->rollBack(); rc_fail(409, 'exists', 'An account with this email already exists. Sign in instead.'); }
  } elseif ($t['kind'] === 'invite') {
    $name = rc_str($b['name'] ?? '', 120) ?: $t['name'];
    if ($name === '') { $db->rollBack(); rc_fail(400, 'bad_name', 'Enter your name.'); }
    if (rc_one('SELECT id FROM rc_users WHERE email = ?', [$t['email']])) { $db->rollBack(); rc_fail(409, 'exists', 'An account with this email already exists. Sign in instead.'); }
    rc_q('INSERT INTO rc_users (studio_id, email, name, pass, role, created) VALUES (?, ?, ?, ?, ?, ?)', [$t['studio_id'], $t['email'], $name, password_hash($pass, PASSWORD_DEFAULT), 'designer', time()]);
    $uid = (int)$db->lastInsertId();
  } else {
    $uid = (int)$t['user_id'];
    rc_q('UPDATE rc_users SET pass = ?, active = 1 WHERE id = ? AND studio_id = ?', [password_hash($pass, PASSWORD_DEFAULT), $uid, $t['studio_id']]);
    rc_q('DELETE FROM rc_sessions WHERE user_id = ?', [$uid]);
  }
  $db->commit();
  rc_clear('login-em:' . $t['email']);
  rc_start_session(['id' => $uid]);
  route_me_for($uid);
}

/* ---------- sync: homes and the shared library ---------- */
function home_id(string $id): string {
  if (!preg_match('/^hm_[A-Za-z0-9_-]{1,60}$/', $id)) rc_fail(400, 'bad_id', 'Unknown home.');
  return $id;
}
function route_sync(): void {
  $u = rc_need_user();
  $since = max(0, (int)($_GET['since'] ?? 0));
  $cursor = (int)rc_q('SELECT seq FROM rc_studios WHERE id = ?', [$u['studio_id']])->fetchColumn();
  [$where, $args] = rc_home_scope($u);
  $rows = rc_q("SELECT h.id, h.rev, h.seq, h.deleted, h.data, h.created_by FROM rc_homes h WHERE $where AND h.seq > ? ORDER BY h.seq", array_merge($args, [$since]))->fetchAll();
  $homes = [];
  $client = $u['role'] === 'client';
  foreach ($rows as $r) {
    $data = $r['deleted'] ? null : json_decode($r['data'], true);
    if ($client && is_array($data)) $data = portal_client_home($data);
    $homes[] = ['id' => $r['id'], 'rev' => (int)$r['rev'], 'by' => $client ? 0 : (int)$r['created_by'], 'deleted' => (bool)$r['deleted'], 'data' => $data];
  }
  /* every home this person may open right now, so a browser can drop homes that were unshared */
  $ids = array_column(rc_q("SELECT h.id FROM rc_homes h WHERE $where AND h.deleted = 0", $args)->fetchAll(), 'id');
  $lib = $client ? null : rc_one('SELECT rev, seq, data FROM rc_library WHERE studio_id = ? AND seq > ?', [$u['studio_id'], $since]);
  /* a client's library is only the pieces in their homes, at client price; it is rebuilt whenever anything changed */
  if ($client && ($homes || $since === 0 || (int)(rc_one('SELECT seq FROM rc_library WHERE studio_id = ?', [$u['studio_id']])['seq'] ?? 0) > $since)) {
    $all = array_map(fn($r) => portal_client_home(json_decode($r['data'], true) ?: []), rc_q("SELECT h.data FROM rc_homes h WHERE $where AND h.deleted = 0", $args)->fetchAll());
    $lib = ['rev' => $cursor, 'seq' => $cursor, 'data' => json_encode(portal_client_library($u, $all))];
  }
  /* who each home belongs to, for the Homes screen. Only owners see other people's names;
     designers and clients learn only whether a home is their own. */
  $who = [];
  $owner = $u['role'] === 'owner';
  foreach (rc_q("SELECT h.id, h.created_by, u.name FROM rc_homes h LEFT JOIN rc_users u ON u.id = h.created_by WHERE $where AND h.deleted = 0", $args)->fetchAll() as $r) {
    $mine = (int)$r['created_by'] === (int)$u['id'];
    $who[$r['id']] = $owner || $mine
      ? ['by' => (int)$r['created_by'], 'name' => (string)($r['name'] ?? ''), 'shared' => []]
      : ['by' => 0, 'name' => '', 'shared' => []];
  }
  if ($u['role'] === 'owner') {
    foreach (rc_q("SELECT a.home_id, u.name FROM rc_home_access a JOIN rc_users u ON u.id = a.user_id WHERE a.studio_id = ? AND a.role = 'designer' AND u.active = 1 ORDER BY u.name", [$u['studio_id']])->fetchAll() as $r) {
      if (isset($who[$r['home_id']])) $who[$r['home_id']]['shared'][] = (string)$r['name'];
    }
  }
  rc_json([
    'cursor' => $cursor,
    'homes' => $homes,
    'ids' => $ids,
    'who' => (object)$who,
    'library' => $lib ? ['rev' => (int)$lib['rev'], 'data' => json_decode($lib['data'], true)] : null,
    'feedback' => (object)portal_feedback_summary($u, $ids),
  ]);
}
/* save one home. base is the revision the browser last saw; a different one means someone else saved first */
function route_home_put(): void {
  $u = rc_need_member();
  $id = home_id((string)($_GET['id'] ?? ''));
  $raw = file_get_contents('php://input');
  if (strlen($raw) > RC_MAX_HOME) rc_fail(413, 'too_big', 'This home is too large to save to the server.');
  $b = json_decode($raw, true);
  if (!is_array($b) || !is_array($b['data'] ?? null)) rc_fail(400, 'bad_json', 'The request was not valid JSON.');
  $data = $b['data'];
  if (($data['id'] ?? '') !== $id || !is_array($data['rooms'] ?? null)) rc_fail(400, 'bad_home', 'That is not a Design Desk home.');
  $base = (int)($b['base'] ?? 0);
  $db = rc_db(); $db->beginTransaction();
  $cur = rc_one('SELECT rev, deleted FROM rc_homes WHERE studio_id = ? AND id = ? FOR UPDATE', [$u['studio_id'], $id]);
  if ($cur && !rc_can_open($u, $id)) { $db->rollBack(); rc_fail(404, 'not_found', 'Unknown home.'); }
  $curRev = $cur ? (int)$cur['rev'] : 0;
  if ($curRev !== $base && !($cur && (int)$cur['deleted'] && !empty($b['restore']))) {
    $db->rollBack();
    $row = rc_one('SELECT rev, deleted, data FROM rc_homes WHERE studio_id = ? AND id = ?', [$u['studio_id'], $id]);
    rc_fail(409, 'conflict', 'This home was changed somewhere else.', ['rev' => (int)$row['rev'], 'deleted' => (bool)$row['deleted'], 'data' => $row['deleted'] ? null : json_decode($row['data'], true)]);
  }
  $seq = rc_next_seq($u['studio_id']);
  $json = json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  $name = mb_substr((string)($data['info']['name'] ?? ''), 0, 200);
  if ($cur) rc_q('UPDATE rc_homes SET rev = ?, seq = ?, deleted = 0, name = ?, data = ?, updated = ?, updated_by = ? WHERE studio_id = ? AND id = ?', [$curRev + 1, $seq, $name, $json, time(), $u['id'], $u['studio_id'], $id]);
  else rc_q('INSERT INTO rc_homes (studio_id, id, rev, seq, deleted, name, data, updated, updated_by, created_by) VALUES (?, ?, 1, ?, 0, ?, ?, ?, ?, ?)', [$u['studio_id'], $id, $seq, $name, $json, time(), $u['id'], $u['id']]);
  $db->commit();
  rc_json(['rev' => $curRev + 1, 'seq' => $seq]);
}
function route_home_delete(): void {
  $u = rc_need_member();
  $id = home_id((string)($_GET['id'] ?? ''));
  $db = rc_db(); $db->beginTransaction();
  $cur = rc_one('SELECT rev FROM rc_homes WHERE studio_id = ? AND id = ? FOR UPDATE', [$u['studio_id'], $id]);
  if (!$cur || !rc_can_open($u, $id)) { $db->rollBack(); rc_json(['ok' => true, 'rev' => 0]); }
  $seq = rc_next_seq($u['studio_id']);
  /* keep a tombstone so other browsers learn about the delete; the content goes */
  rc_q("UPDATE rc_homes SET rev = rev + 1, seq = ?, deleted = 1, data = '{}', updated = ?, updated_by = ? WHERE studio_id = ? AND id = ?", [$seq, time(), $u['id'], $u['studio_id'], $id]);
  $db->commit();
  rc_json(['ok' => true, 'rev' => (int)$cur['rev'] + 1]);
}

/* sharing: owners choose which designers can open a home besides the person who created it */
function route_home_access(): void {
  $u = rc_need_owner();
  $id = home_id((string)($_GET['id'] ?? ''));
  $h = rc_one('SELECT created_by FROM rc_homes WHERE studio_id = ? AND id = ? AND deleted = 0', [$u['studio_id'], $id]);
  $given = [];
  if ($h) foreach (rc_q('SELECT user_id FROM rc_home_access WHERE studio_id = ? AND home_id = ?', [$u['studio_id'], $id])->fetchAll() as $r) $given[(int)$r['user_id']] = 1;
  $people = rc_q("SELECT id, name, email, role FROM rc_users WHERE studio_id = ? AND active = 1 AND role IN ('owner', 'designer') ORDER BY name", [$u['studio_id']])->fetchAll();
  rc_json([
    'saved' => (bool)$h,
    'created_by' => $h ? (int)$h['created_by'] : $u['id'],
    'people' => array_map(fn($p) => ['id' => (int)$p['id'], 'name' => $p['name'], 'email' => $p['email'], 'role' => $p['role'], 'access' => isset($given[(int)$p['id']])], $people),
  ]);
}
function route_home_access_set(): void {
  $u = rc_need_owner(); $b = rc_body();
  $id = home_id((string)($b['id'] ?? ''));
  $uid = (int)($b['user_id'] ?? 0);
  $grant = !empty($b['access']);
  $db = rc_db(); $db->beginTransaction();
  $h = rc_one('SELECT id FROM rc_homes WHERE studio_id = ? AND id = ? AND deleted = 0 FOR UPDATE', [$u['studio_id'], $id]);
  if (!$h) { $db->rollBack(); rc_fail(404, 'not_found', 'Save this home first, then share it.'); }
  $p = rc_one("SELECT id FROM rc_users WHERE id = ? AND studio_id = ? AND active = 1 AND role = 'designer'", [$uid, $u['studio_id']]);
  if (!$p) { $db->rollBack(); rc_fail(404, 'not_found', 'That designer is not on your team.'); }
  if ($grant) rc_q('INSERT IGNORE INTO rc_home_access (studio_id, home_id, user_id, role, added, added_by) VALUES (?, ?, ?, ?, ?, ?)', [$u['studio_id'], $id, $uid, 'designer', time(), $u['id']]);
  else rc_q('DELETE FROM rc_home_access WHERE studio_id = ? AND home_id = ? AND user_id = ?', [$u['studio_id'], $id, $uid]);
  /* move the home forward so the designer's next sync picks it up */
  $seq = rc_next_seq($u['studio_id']);
  rc_q('UPDATE rc_homes SET seq = ? WHERE studio_id = ? AND id = ?', [$seq, $u['studio_id'], $id]);
  $db->commit();
  rc_json(['ok' => true]);
}

function route_library_put(): void {
  $u = rc_need_member();
  $raw = file_get_contents('php://input');
  if (strlen($raw) > RC_MAX_HOME) rc_fail(413, 'too_big', 'Your catalogs are too large to save to the server.');
  $b = json_decode($raw, true);
  if (!is_array($b) || !is_array($b['data'] ?? null)) rc_fail(400, 'bad_json', 'The request was not valid JSON.');
  $base = (int)($b['base'] ?? 0);
  $db = rc_db(); $db->beginTransaction();
  $cur = rc_one('SELECT rev, data FROM rc_library WHERE studio_id = ? FOR UPDATE', [$u['studio_id']]);
  $curRev = $cur ? (int)$cur['rev'] : 0;
  if ($curRev !== $base) { $db->rollBack(); rc_fail(409, 'conflict', 'Your library was changed somewhere else.', ['rev' => $curRev, 'data' => json_decode($cur['data'], true)]); }
  $seq = rc_next_seq($u['studio_id']);
  $json = json_encode($b['data'], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  if ($cur) rc_q('UPDATE rc_library SET rev = ?, seq = ?, data = ?, updated = ? WHERE studio_id = ?', [$curRev + 1, $seq, $json, time(), $u['studio_id']]);
  else rc_q('INSERT INTO rc_library (studio_id, rev, seq, data, updated) VALUES (?, 1, ?, ?, ?)', [$u['studio_id'], $seq, $json, time()]);
  $db->commit();
  rc_json(['rev' => $curRev + 1, 'seq' => $seq]);
}

/* ---------- photos ---------- */
function media_id(string $id): string {
  if (!preg_match('/^md_[A-Za-z0-9]{4,40}$/', $id)) rc_fail(400, 'bad_id', 'Unknown photo.');
  return $id;
}
function route_media_missing(): void {
  $u = rc_need_member(); $b = rc_body();
  $ids = array_values(array_unique(array_filter(array_map('strval', (array)($b['ids'] ?? [])), fn($i) => (bool)preg_match('/^md_[A-Za-z0-9]{4,40}$/', $i))));
  $ids = array_slice($ids, 0, 2000);
  if (!$ids) rc_json(['missing' => []]);
  $have = [];
  foreach (array_chunk($ids, 200) as $chunk) {
    $in = implode(',', array_fill(0, count($chunk), '?'));
    foreach (rc_q("SELECT id FROM rc_media WHERE studio_id = ? AND id IN ($in)", array_merge([$u['studio_id']], $chunk))->fetchAll() as $r) $have[$r['id']] = 1;
  }
  rc_json(['missing' => array_values(array_filter($ids, fn($i) => !isset($have[$i])))]);
}
function route_media_put(): void {
  $u = rc_need_member();
  $id = media_id((string)($_GET['id'] ?? ''));
  $mime = strtolower(trim(explode(';', (string)($_SERVER['CONTENT_TYPE'] ?? ''))[0]));
  if (!in_array($mime, RC_MIMES, true)) rc_fail(415, 'bad_type', 'Only photos and .glb 3D models can be uploaded.');
  $bytes = file_get_contents('php://input');
  if ($bytes === '' || strlen($bytes) > RC_MAX_MEDIA) rc_fail(413, 'too_big', 'That file is too large.');
  rc_q('INSERT IGNORE INTO rc_media (studio_id, id, mime, size, data, created) VALUES (?, ?, ?, ?, ?, ?)', [$u['studio_id'], $id, $mime, strlen($bytes), $bytes, time()]);
  rc_json(['ok' => true]);
}
function route_media_get(): void {
  $u = rc_need_user();
  $id = media_id((string)($_GET['id'] ?? ''));
  $r = rc_one('SELECT mime, data FROM rc_media WHERE studio_id = ? AND id = ?', [$u['studio_id'], $id]);
  if (!$r) rc_fail(404, 'not_found', 'Photo not found.');
  header('Content-Type: ' . (in_array($r['mime'], RC_MIMES, true) ? $r['mime'] : 'application/octet-stream'));
  header("Content-Security-Policy: sandbox; default-src 'none'; style-src 'unsafe-inline'");
  header('Cache-Control: private, max-age=31536000, immutable');
  header('Content-Length: ' . strlen($r['data']));
  echo $r['data'];
  exit;
}
