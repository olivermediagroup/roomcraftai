<?php
/* Design Desk server: config, database, sessions, rate limits.
   Loaded only by api/index.php. Secrets live in the site's .env file, never in the repo. */
declare(strict_types=1);
if (!defined('RC_API')) { http_response_code(404); exit; }

const RC_SESSION_DAYS = 30;
const RC_TOKEN_DAYS = 7;
const RC_COOKIE = 'rc_sess';
const RC_MAX_HOME = 25 * 1024 * 1024;
const RC_MAX_MEDIA = 15 * 1024 * 1024;
const RC_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif', 'model/gltf-binary'];

/* ---------- config ---------- */
function rc_env(): array {
  static $env = null;
  if ($env !== null) return $env;
  $env = [];
  foreach ([dirname(__DIR__) . '/.env', dirname(__DIR__, 2) . '/.env'] as $f) {
    if (!is_readable($f)) continue;
    foreach (file($f, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $line) {
      $line = trim($line);
      if ($line === '' || $line[0] === '#') continue;
      if (str_starts_with($line, 'export ')) $line = substr($line, 7);
      $eq = strpos($line, '=');
      if ($eq === false) continue;
      $k = trim(substr($line, 0, $eq)); $v = trim(substr($line, $eq + 1));
      if (strlen($v) > 1 && ($v[0] === '"' || $v[0] === "'") && substr($v, -1) === $v[0]) $v = substr($v, 1, -1);
      if (!isset($env[$k])) $env[$k] = $v;
    }
    break;
  }
  return $env;
}
function rc_cfg(string $k, string $def = ''): string {
  $v = getenv($k);
  if ($v !== false && $v !== '') return $v;
  $e = rc_env();
  return isset($e[$k]) && $e[$k] !== '' ? $e[$k] : $def;
}
function rc_key(): string {
  $k = rc_cfg('RC_APP_KEY');
  if (strlen($k) < 32) rc_fail(503, 'not_configured', 'The server is missing its app key.');
  return $k;
}

/* ---------- responses ---------- */
function rc_json($data, int $code = 200): void {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  exit;
}
function rc_fail(int $code, string $err, string $msg = '', array $extra = []): void {
  rc_json(array_merge(['error' => $err, 'message' => $msg], $extra), $code);
}
function rc_body(): array {
  $raw = file_get_contents('php://input');
  if ($raw === '' || $raw === false) return [];
  $d = json_decode($raw, true);
  if (!is_array($d)) rc_fail(400, 'bad_json', 'The request was not valid JSON.');
  return $d;
}
function rc_str($v, int $max = 200): string { return mb_substr(trim(is_scalar($v) ? (string)$v : ''), 0, $max); }

/* ---------- database ---------- */
function rc_db(): PDO {
  static $pdo = null;
  if ($pdo) return $pdo;
  $name = rc_cfg('RC_DB_NAME');
  if ($name === '') rc_fail(503, 'not_configured', 'The server database is not set up yet.');
  $host = rc_cfg('RC_DB_HOST', '127.0.0.1');
  $port = rc_cfg('RC_DB_PORT', '3306');
  try {
    $pdo = new PDO("mysql:host=$host;port=$port;dbname=$name;charset=utf8mb4", rc_cfg('RC_DB_USER'), rc_cfg('RC_DB_PASS'), [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC, PDO::ATTR_EMULATE_PREPARES => false,
    ]);
  } catch (Throwable $e) {
    error_log('Design Desk DB: ' . $e->getMessage());
    rc_fail(503, 'db_down', 'The server database is not reachable.');
  }
  rc_migrate($pdo);
  return $pdo;
}
function rc_q(string $sql, array $args = []): PDOStatement { $s = rc_db()->prepare($sql); $s->execute($args); return $s; }
function rc_one(string $sql, array $args = []): ?array { $r = rc_q($sql, $args)->fetch(); return $r ?: null; }

function rc_migrate(PDO $pdo): void {
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_meta (k VARCHAR(40) PRIMARY KEY, v TEXT NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $ver = (int)($pdo->query("SELECT v FROM rc_meta WHERE k='schema'")->fetchColumn() ?: 0);
  if ($ver >= 3) return;
  if ($ver < 1) rc_migrate_v1($pdo);
  if ($ver < 2) rc_migrate_v2($pdo);
  rc_migrate_v3($pdo);
}
function rc_migrate_v1(PDO $pdo): void {
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_studios (
    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL, seq BIGINT NOT NULL DEFAULT 0, created INT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_users (
    id INT AUTO_INCREMENT PRIMARY KEY, studio_id INT NOT NULL, email VARCHAR(190) NOT NULL UNIQUE, name VARCHAR(120) NOT NULL,
    pass VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL, active TINYINT NOT NULL DEFAULT 1, created INT NOT NULL, last_login INT NULL,
    KEY (studio_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_sessions (
    id CHAR(64) PRIMARY KEY, user_id INT NOT NULL, created INT NOT NULL, expires INT NOT NULL, seen INT NOT NULL, agent VARCHAR(200) NOT NULL DEFAULT '',
    KEY (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_tokens (
    id CHAR(64) PRIMARY KEY, kind VARCHAR(20) NOT NULL, studio_id INT NOT NULL, user_id INT NULL, email VARCHAR(190) NOT NULL DEFAULT '',
    name VARCHAR(120) NOT NULL DEFAULT '', role VARCHAR(20) NOT NULL DEFAULT 'designer', created_by INT NOT NULL, created INT NOT NULL, expires INT NOT NULL, used INT NULL,
    KEY (studio_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_attempts (
    k CHAR(64) NOT NULL, at INT NOT NULL, KEY (k, at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_homes (
    studio_id INT NOT NULL, id VARCHAR(64) NOT NULL, rev INT NOT NULL, seq BIGINT NOT NULL, deleted TINYINT NOT NULL DEFAULT 0,
    name VARCHAR(200) NOT NULL DEFAULT '', data LONGTEXT NOT NULL, updated INT NOT NULL, updated_by INT NOT NULL,
    PRIMARY KEY (studio_id, id), KEY (studio_id, seq)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_library (
    studio_id INT PRIMARY KEY, rev INT NOT NULL, seq BIGINT NOT NULL, data LONGTEXT NOT NULL, updated INT NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_media (
    studio_id INT NOT NULL, id VARCHAR(64) NOT NULL, mime VARCHAR(60) NOT NULL, size INT NOT NULL, data LONGBLOB NOT NULL, created INT NOT NULL,
    PRIMARY KEY (studio_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("REPLACE INTO rc_meta (k, v) VALUES ('schema', '1')");
}
/* v2: every home has a creator, and per-home access rows say who else may open it.
   Owners see every home in the studio; designers see homes they created or were given;
   clients (portal, coming next) will see only homes they are invited to. */
function rc_migrate_v2(PDO $pdo): void {
  $cols = $pdo->query("SHOW COLUMNS FROM rc_homes LIKE 'created_by'")->fetchAll();
  if (!$cols) {
    $pdo->exec("ALTER TABLE rc_homes ADD COLUMN created_by INT NOT NULL DEFAULT 0, ADD KEY studio_creator (studio_id, created_by)");
    /* homes saved before this change belong to whoever saved them last (today, the owner) */
    $pdo->exec("UPDATE rc_homes SET created_by = updated_by WHERE created_by = 0");
  }
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_home_access (
    studio_id INT NOT NULL, home_id VARCHAR(64) NOT NULL, user_id INT NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'designer',
    added INT NOT NULL, added_by INT NOT NULL,
    PRIMARY KEY (studio_id, home_id, user_id), KEY (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("REPLACE INTO rc_meta (k, v) VALUES ('schema', '2')");
}

/* v3: the client portal. Client invites name the home they open, and clients and the studio
   leave feedback on rooms, pieces and moodboard cards. */
function rc_migrate_v3(PDO $pdo): void {
  $cols = $pdo->query("SHOW COLUMNS FROM rc_tokens LIKE 'home_id'")->fetchAll();
  if (!$cols) $pdo->exec("ALTER TABLE rc_tokens ADD COLUMN home_id VARCHAR(64) NOT NULL DEFAULT ''");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_feedback (
    id INT AUTO_INCREMENT PRIMARY KEY, studio_id INT NOT NULL, home_id VARCHAR(64) NOT NULL, room_id VARCHAR(64) NOT NULL DEFAULT '',
    target VARCHAR(90) NOT NULL DEFAULT '', kind VARCHAR(12) NOT NULL, body TEXT NOT NULL, user_id INT NOT NULL, created INT NOT NULL, resolved INT NULL,
    KEY home_feed (studio_id, home_id, id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("CREATE TABLE IF NOT EXISTS rc_feedback_seen (
    user_id INT NOT NULL, studio_id INT NOT NULL, home_id VARCHAR(64) NOT NULL, seen INT NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, studio_id, home_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  $pdo->exec("REPLACE INTO rc_meta (k, v) VALUES ('schema', '3')");
}

/* ---------- hashing and tokens ---------- */
function rc_hash(string $v): string { return hash_hmac('sha256', $v, rc_key()); }
function rc_token(): string { return rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '='); }
function rc_ip(): string { return (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0'); }

/* ---------- rate limits: failed attempts per key inside a window ---------- */
function rc_limited(string $key, int $max, int $window): bool {
  $k = rc_hash('rl:' . $key);
  rc_q('DELETE FROM rc_attempts WHERE at < ?', [time() - 86400]);
  $n = (int)rc_q('SELECT COUNT(*) FROM rc_attempts WHERE k = ? AND at > ?', [$k, time() - $window])->fetchColumn();
  return $n >= $max;
}
function rc_strike(string $key): void { rc_q('INSERT INTO rc_attempts (k, at) VALUES (?, ?)', [rc_hash('rl:' . $key), time()]); }
function rc_clear(string $key): void { rc_q('DELETE FROM rc_attempts WHERE k = ?', [rc_hash('rl:' . $key)]); }
function rc_guard(array $keys): void {
  foreach ($keys as [$key, $max, $window]) {
    if (rc_limited($key, $max, $window)) rc_fail(429, 'too_many', 'Too many tries. Wait 15 minutes and try again.');
  }
}

/* ---------- sessions ---------- */
function rc_https(): bool {
  return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') || (($_SERVER['SERVER_PORT'] ?? '') === '443');
}
function rc_set_cookie(string $value, int $expires): void {
  setcookie(RC_COOKIE, $value, ['expires' => $expires, 'path' => '/', 'secure' => rc_https(), 'httponly' => true, 'samesite' => 'Lax']);
}
function rc_start_session(array $user): void {
  $tok = rc_token();
  $exp = time() + RC_SESSION_DAYS * 86400;
  rc_q('INSERT INTO rc_sessions (id, user_id, created, expires, seen, agent) VALUES (?, ?, ?, ?, ?, ?)',
    [rc_hash('s:' . $tok), $user['id'], time(), $exp, time(), mb_substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 200)]);
  rc_q('UPDATE rc_users SET last_login = ? WHERE id = ?', [time(), $user['id']]);
  rc_q('DELETE FROM rc_sessions WHERE expires < ?', [time()]);
  rc_set_cookie($tok, $exp);
}
function rc_end_session(): void {
  $tok = $_COOKIE[RC_COOKIE] ?? '';
  if ($tok !== '') rc_q('DELETE FROM rc_sessions WHERE id = ?', [rc_hash('s:' . $tok)]);
  rc_set_cookie('', time() - 3600);
}
/* the signed-in user, or null. Sessions slide forward while in use. */
function rc_user(): ?array {
  static $u = false;
  if ($u !== false) return $u;
  $u = null;
  $tok = $_COOKIE[RC_COOKIE] ?? '';
  if (!is_string($tok) || strlen($tok) < 30 || strlen($tok) > 100) return null;
  $sid = rc_hash('s:' . $tok);
  $row = rc_one('SELECT s.id AS sid, s.expires, s.seen, u.id, u.studio_id, u.email, u.name, u.role, u.active FROM rc_sessions s JOIN rc_users u ON u.id = s.user_id WHERE s.id = ?', [$sid]);
  if (!$row || (int)$row['expires'] < time() || !(int)$row['active']) return null;
  if (time() - (int)$row['seen'] > 3600) {
    $exp = time() + RC_SESSION_DAYS * 86400;
    rc_q('UPDATE rc_sessions SET seen = ?, expires = ? WHERE id = ?', [time(), $exp, $sid]);
    rc_set_cookie($tok, $exp);
  }
  $u = ['id' => (int)$row['id'], 'studio_id' => (int)$row['studio_id'], 'email' => $row['email'], 'name' => $row['name'], 'role' => $row['role']];
  return $u;
}
function rc_need_user(): array { $u = rc_user(); if (!$u) rc_fail(401, 'signed_out', 'Please sign in.'); return $u; }
/* designers and owners; clients only ever read the homes they were invited to */
function rc_need_member(): array { $u = rc_need_user(); if (!in_array($u['role'], ['owner', 'designer'], true)) rc_fail(403, 'not_allowed', 'Your account can only view the homes shared with you.'); return $u; }
function rc_need_owner(): array { $u = rc_need_user(); if ($u['role'] !== 'owner') rc_fail(403, 'not_allowed', 'Only the studio owner can do that.'); return $u; }

function rc_public_user(array $u): array { return ['id' => (int)$u['id'], 'email' => $u['email'], 'name' => $u['name'], 'role' => $u['role']]; }
function rc_valid_email(string $e): bool { return (bool)filter_var($e, FILTER_VALIDATE_EMAIL) && strlen($e) <= 190; }
function rc_check_password(string $p): void {
  if (mb_strlen($p) < 10) rc_fail(400, 'weak_password', 'Use at least 10 characters for your password.');
  if (strlen($p) > 200) rc_fail(400, 'weak_password', 'That password is too long.');
}
/* which homes a person may open. Returns a SQL condition on rc_homes aliased h, plus its arguments. */
function rc_home_scope(array $u): array {
  if ($u['role'] === 'owner') return ['h.studio_id = ?', [$u['studio_id']]];
  $mine = $u['role'] === 'client' ? '0 = 1' : 'h.created_by = ?';
  $args = $u['role'] === 'client' ? [] : [$u['id']];
  return ["h.studio_id = ? AND ($mine OR EXISTS (SELECT 1 FROM rc_home_access a WHERE a.studio_id = h.studio_id AND a.home_id = h.id AND a.user_id = ?))",
    array_merge([$u['studio_id']], $args, [$u['id']])];
}
function rc_can_open(array $u, string $id): bool {
  [$where, $args] = rc_home_scope($u);
  return (bool)rc_one("SELECT 1 AS ok FROM rc_homes h WHERE $where AND h.id = ?", array_merge($args, [$id]));
}
function rc_next_seq(int $studio): int {
  rc_q('UPDATE rc_studios SET seq = LAST_INSERT_ID(seq + 1) WHERE id = ?', [$studio]);
  return (int)rc_db()->query('SELECT LAST_INSERT_ID()')->fetchColumn();
}
/* links point at the app itself, so they work on the test address today and the real domain later.
   RC_LINK_URL overrides the address used in emailed links: a brand-new domain in a link can get mail
   silently dropped by Gmail, so links can go through an older address that forwards to the app. */
function rc_link(string $tok): string {
  $base = rc_cfg('RC_LINK_URL');
  if ($base === '') $base = rc_cfg('RC_PUBLIC_URL');
  if ($base === '') {
    $host = preg_replace('/[^A-Za-z0-9.:-]/', '', (string)($_SERVER['HTTP_HOST'] ?? 'localhost'));
    $dir = rtrim(str_replace('\\', '/', dirname(dirname((string)($_SERVER['SCRIPT_NAME'] ?? '/api/index.php')))), '/');
    $base = (rc_https() ? 'https' : 'http') . '://' . $host . $dir;
  }
  return rtrim($base, '/') . '/#join=' . $tok;
}

/* ---------- email, sent through Resend (https://resend.com) ----------
   Needs RC_RESEND_KEY and RC_MAIL_FROM in .env. Without them the app keeps showing links on screen to copy. */
function rc_mail_on(): bool { return rc_cfg('RC_RESEND_KEY') !== '' && rc_cfg('RC_MAIL_FROM') !== ''; }
function rc_mail(string $to, string $subject, string $html, string $text): bool {
  if (!rc_mail_on() || !rc_valid_email($to)) return false;
  $payload = json_encode(['from' => rc_cfg('RC_MAIL_FROM'), 'to' => [$to], 'subject' => $subject, 'html' => $html, 'text' => $text], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
  $url = rc_cfg('RC_RESEND_URL', 'https://api.resend.com/emails');
  $headers = ['Authorization: Bearer ' . rc_cfg('RC_RESEND_KEY'), 'Content-Type: application/json', 'User-Agent: DesignDesk/1.0'];
  $code = 0; $body = '';
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $payload, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 12]);
    $body = (string)curl_exec($c);
    $code = (int)curl_getinfo($c, CURLINFO_HTTP_CODE);
    curl_close($c);
  } else {
    $ctx = stream_context_create(['http' => ['method' => 'POST', 'header' => implode("\r\n", $headers), 'content' => $payload, 'timeout' => 12, 'ignore_errors' => true]]);
    $body = (string)@file_get_contents($url, false, $ctx);
    if (isset($http_response_header[0]) && preg_match('/\s(\d{3})\s/', $http_response_header[0], $m)) $code = (int)$m[1];
  }
  if ($code < 200 || $code >= 300) { error_log('Design Desk mail: HTTP ' . $code . ' ' . mb_substr($body, 0, 300)); return false; }
  return true;
}
/* one plain, branded layout for every message: a greeting, a few lines, one button */
function rc_mail_layout(string $title, array $lines, string $button, string $link, string $foot): array {
  $e = fn($s) => htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
  $p = implode('', array_map(fn($l) => '<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#3C3946">' . $e($l) . '</p>', $lines));
  $html = '<!doctype html><html><body style="margin:0;background:#F5F5F7;font-family:Roboto,Helvetica,Arial,sans-serif">'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F5F7;padding:32px 16px"><tr><td align="center">'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:18px;padding:32px 28px">'
    . '<tr><td><p style="margin:0 0 20px;font-family:Montserrat,Helvetica,Arial,sans-serif;font-weight:700;font-size:18px;color:#6A11CB">Design Desk</p>'
    . '<h1 style="margin:0 0 16px;font-family:Montserrat,Helvetica,Arial,sans-serif;font-size:22px;line-height:1.3;color:#1F1F1F">' . $e($title) . '</h1>' . $p
    . '<p style="margin:22px 0"><a href="' . $e($link) . '" style="display:inline-block;background:#6A11CB;background-image:linear-gradient(100deg,#6A11CB,#9D35C2 48%,#FF7A3D);color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;padding:13px 26px;border-radius:999px">' . $e($button) . '</a></p>'
    . '<p style="margin:0 0 8px;font-size:12.5px;line-height:1.5;color:#6F6A7B">If the button does not work, copy this link into your browser:<br><span style="word-break:break-all">' . $e($link) . '</span></p>'
    . '<p style="margin:16px 0 0;font-size:12.5px;line-height:1.5;color:#6F6A7B">' . $e($foot) . '</p>'
    . '</td></tr></table></td></tr></table></body></html>';
  $text = $title . "\n\n" . implode("\n\n", $lines) . "\n\n" . $button . ': ' . $link . "\n\n" . $foot . "\n";
  return [$html, $text];
}
