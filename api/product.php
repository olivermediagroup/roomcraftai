<?php
/* Design Desk server: read a product page from a brand's site.
   Loaded only by api/index.php. Two halves:
   1. rc_fetch: a guarded download. The address comes from a person, so it may only reach public web servers:
      every host is looked up, every address it has must be public, and the connection is pinned to that address.
   2. rc_product_parse: finds the name, price, photos and size in the page. It uses the product data stores publish for
      search engines (JSON-LD, Open Graph), Shopify and WooCommerce product data, then sizes written in the page text.
   All sizes come back in inches: w (side to side), d (front to back), h (floor to top). */
declare(strict_types=1);
if (!defined('RC_API')) { http_response_code(404); exit; }

const RC_PAGE_MAX = 5 * 1024 * 1024;
const RC_PHOTO_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

/* ====================== guarded download ====================== */
function rc_ip_public(string $ip): bool {
  if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)) return false;
  $n = ip2long($ip);
  /* ranges PHP does not count as private: shared address space, protocol assignments, benchmarking, multicast */
  foreach ([['100.64.0.0', 10], ['192.0.0.0', 24], ['198.18.0.0', 15], ['224.0.0.0', 4]] as [$net, $bits]) {
    if (($n >> (32 - $bits)) === (ip2long($net) >> (32 - $bits))) return false;
  }
  return true;
}
/* a plain http(s) address on a named public host, or null */
function rc_url_parts(string $url): ?array {
  if (strlen($url) > 2000 || preg_match('/[\x00-\x20\x7f\\\\]/', $url)) return null;
  $p = parse_url($url);
  if (!$p || isset($p['user']) || isset($p['pass'])) return null;
  $scheme = strtolower($p['scheme'] ?? '');
  $host = strtolower(rtrim($p['host'] ?? '', '.'));
  if (!in_array($scheme, ['http', 'https'], true)) return null;
  $port = $p['port'] ?? ($scheme === 'https' ? 443 : 80);
  if ($port !== ($scheme === 'https' ? 443 : 80)) return null;
  /* names only: a last label made of letters rules out every way of writing a bare IP address */
  if (strlen($host) > 253 || !preg_match('/^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/', $host)) return null;
  return ['scheme' => $scheme, 'host' => $host, 'port' => $port, 'path' => $p['path'] ?? '/', 'query' => $p['query'] ?? ''];
}
function rc_abs_url(string $u, string $base): string {
  $u = trim(html_entity_decode($u, ENT_QUOTES | ENT_HTML5, 'UTF-8'));
  $b = parse_url($base);
  if ($u === '' || !$b || empty($b['host'])) return '';
  if (str_starts_with($u, '//')) $u = 'https:' . $u;
  elseif (!preg_match('#^[a-z][a-z0-9+.-]*:#i', $u)) {
    $root = $b['scheme'] . '://' . $b['host'];
    if ($u[0] === '/') $u = $root . $u;
    elseif ($u[0] === '?') $u = $root . ($b['path'] ?? '/') . $u;
    else $u = $root . preg_replace('#[^/]*$#', '', $b['path'] ?? '/') . $u;
  }
  $u = str_replace(' ', '%20', $u);
  return preg_match('#^https?://#i', $u) ? $u : '';
}
/* returns ['ok' => bool, 'why' => '', 'code' => int, 'type' => '', 'body' => '', 'url' => final address] */
function rc_fetch(string $url, string $accept, int $max, bool $partial, float $deadline): array {
  $fail = fn(string $why, int $code = 0) => ['ok' => false, 'why' => $why, 'code' => $code, 'type' => '', 'body' => '', 'url' => $url];
  for ($hop = 0; $hop < 6; $hop++) {
    $p = rc_url_parts($url);
    if (!$p) return $fail('bad_url');
    $ips = gethostbynamel($p['host'] . '.') ?: gethostbynamel($p['host']);
    if (!$ips) return $fail('no_host');
    foreach ($ips as $ip) if (!rc_ip_public($ip)) return $fail('bad_url');
    $left = $deadline - microtime(true);
    if ($left < 1) return $fail('timeout');
    $body = ''; $location = ''; $over = false;
    $c = curl_init($url);
    curl_setopt_array($c, [
      CURLOPT_RESOLVE => [$p['host'] . ':' . $p['port'] . ':' . implode(',', $ips)],
      CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
      CURLOPT_PROXY => '',
      CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
      CURLOPT_FOLLOWLOCATION => false,
      CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_TIMEOUT_MS => (int)(min($left, 15) * 1000),
      CURLOPT_ENCODING => '',
      CURLOPT_USERAGENT => 'Mozilla/5.0 (compatible; DesignDesk/1.0)',
      CURLOPT_HTTPHEADER => ['Accept: ' . $accept, 'Accept-Language: en-US,en;q=0.8'],
      CURLOPT_HEADERFUNCTION => function ($c, $h) use (&$location) {
        if (stripos($h, 'location:') === 0) $location = trim(substr($h, 9));
        return strlen($h);
      },
      CURLOPT_WRITEFUNCTION => function ($c, $chunk) use (&$body, &$over, $max) {
        if (strlen($body) + strlen($chunk) > $max) { $body .= substr($chunk, 0, $max - strlen($body)); $over = true; return -1; }
        $body .= $chunk; return strlen($chunk);
      },
    ]);
    $ok = curl_exec($c);
    $code = (int)curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    $type = strtolower((string)curl_getinfo($c, CURLINFO_CONTENT_TYPE));
    $errno = curl_errno($c);
    curl_close($c);
    if (!$ok && !$over) return $fail($errno === CURLE_OPERATION_TIMEDOUT ? 'timeout' : 'no_connection', $code);
    if ($over && !$partial) return $fail('too_big', $code);
    if ($code >= 300 && $code < 400 && $location !== '') {
      $next = rc_abs_url($location, $url);
      if ($next === '') return $fail('bad_url');
      $url = $next; continue;
    }
    if ($code < 200 || $code >= 300) return $fail(in_array($code, [401, 403, 405, 406, 429, 503], true) ? 'blocked' : ($code === 404 || $code === 410 ? 'gone' : 'http'), $code);
    return ['ok' => true, 'why' => '', 'code' => $code, 'type' => $type, 'body' => $body, 'url' => $url];
  }
  return $fail('redirects');
}
/* "checking your browser" pages answer 200 on some hosts */
function rc_is_challenge(string $html): bool {
  if (!preg_match('#<title[^>]*>(.*?)</title>#is', $html, $m)) return false;
  return (bool)preg_match('/^\s*(just a moment|one moment,? please|attention required|access denied|access to this page has been denied|robot or human|are you a (?:human|robot)|pardon our interruption|security check|verify(?:ing)? you are human)/i', html_entity_decode($m[1], ENT_QUOTES | ENT_HTML5, 'UTF-8'));
}

/* ====================== sizes ====================== */
/* one way of writing quotes, fractions and multiplication signs */
function rc_plain(string $s): string {
  $s = html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
  $s = strtr($s, ["\u{201C}" => '"', "\u{201D}" => '"', "\u{2033}" => '"', "\u{201F}" => '"', "\u{2019}" => "'", "\u{2018}" => "'", "\u{2032}" => "'", "\u{00D7}" => ' x ', "\u{2715}" => ' x ', "\u{00A0}" => ' ', "\u{2009}" => ' ', "\u{202F}" => ' ',
    "\u{200B}" => '', "\u{2044}" => '/', "\u{2013}" => '-', "\u{2014}" => '-', "\u{00BD}" => ' 1/2', "\u{00BC}" => ' 1/4', "\u{00BE}" => ' 3/4', "\u{215B}" => ' 1/8', "\u{215C}" => ' 3/8', "\u{215D}" => ' 5/8', "\u{215E}" => ' 7/8', "\u{2153}" => ' 1/3', "\u{2154}" => ' 2/3', "\u{00D8}" => ' dia ', "\u{00F8}" => ' dia ']);
  $s = str_replace("''", '"', $s);
  return trim((string)preg_replace('/[ \t]+/', ' ', $s));
}
const RC_NUM = '\d+(?:\.\d+)?(?:[ -]\d{1,2}\/\d{1,2})?(?![\d\/])';
const RC_UNIT = '"|inches\b|inch\b|in\b\.?|cms?\b\.?|centimet(?:er|re)s?\b|mms?\b|millimet(?:er|re)s?\b|met(?:er|re)s?\b|m\b';
const RC_LAB = 'widths?|wide|w|depth|deep|d|heights?|high|tall|h|lengths?|long|l|diameter|diam|dia';
/* feet with optional inches, or a number with an optional unit */
const RC_MEAS = '(?:\d+(?:\.\d+)?\s?(?:\'|ft\b\.?|feet\b)(?:\s?' . RC_NUM . '\s?(?:"|inches\b|in\b\.?)?)?|' . RC_NUM . '\s?(?:' . RC_UNIT . ')?)';

function rc_axis(string $lab): string {
  $l = strtolower($lab);
  if ($l === '') return '';
  if (str_starts_with($l, 'dia')) return 'dia';
  if ($l[0] === 't') return 'h';
  return $l[0];
}
function rc_number(string $s): float {
  if (!preg_match('/^\s*(\d+(?:\.\d+)?)(?:[ -](\d{1,2})\/(\d{1,2}))?/', $s, $m)) return 0.0;
  return (float)$m[1] + (isset($m[3]) && (int)$m[3] > 0 ? (int)$m[2] / (int)$m[3] : 0);
}
/* [value, unit] where unit is in, ft, cm, mm, m or '' */
function rc_measure(string $s): array {
  $s = trim($s);
  if (preg_match('/^(\d+(?:\.\d+)?)\s?(?:\'|ft\b\.?|feet\b)\s?(.*)$/i', $s, $m)) return [(float)$m[1] * 12 + rc_number($m[2]), 'ft'];
  $u = '';
  if (preg_match('/(' . RC_UNIT . ')$/i', $s, $m)) {
    $t = strtolower($m[1]);
    $u = $t === '"' || $t[0] === 'i' ? 'in' : ($t[0] === 'c' ? 'cm' : (str_starts_with($t, 'mm') || str_starts_with($t, 'milli') ? 'mm' : 'm'));
  }
  return [rc_number($s), $u];
}
function rc_inches(float $v, string $u): float { return $v * (['cm' => 1 / 2.54, 'mm' => 1 / 25.4, 'm' => 100 / 2.54][$u] ?? 1); }

/* turn axis => inches (and unlabeled values in order) into w, d, h. $kind: rug, bed, wall or '' */
function rc_wdh(array $ax, array $plain, string $kind): array {
  $out = [];
  if (isset($ax['dia'])) $out['w'] = $out['d'] = $ax['dia'];
  foreach (['w', 'd', 'h'] as $k) if (isset($ax[$k])) $out[$k] = $ax[$k];
  if (isset($ax['l'])) {
    /* length is the long side: across the front for tables and sofas, front to back for beds and rugs */
    if (!isset($out['w'])) $out['w'] = $ax['l'];
    elseif (!isset($out['d'])) {
      $a = max($out['w'], $ax['l']); $b = min($out['w'], $ax['l']);
      if ($kind === 'wall' && !isset($out['h'])) $out['h'] = $ax['l'];
      elseif ($kind === 'rug' || $kind === 'bed') { $out['w'] = $b; $out['d'] = $a; }
      else { $out['w'] = $a; $out['d'] = $b; }
    }
  }
  if ($plain) {
    $order = ['w', 'd', 'h'];
    if ($kind === 'wall') $order = count($plain) === 2 || end($plain) <= 4 ? ['w', 'h', 'd'] : $order;
    foreach ($plain as $v) foreach ($order as $k) if (!isset($out[$k])) { $out[$k] = $v; break; }
  }
  foreach ($out as $k => $v) { if ($v < 0.1 || $v > 480) return []; $out[$k] = round($v, 3); }
  return $out;
}
const RC_NOT_OVERALL = '/\b(ship\w*|pack\w*|box(?:ed|es)?|carton\w*|parcel|crate\w*|seats?|seating|arms?|armrest|legs?|interior|inside|inner|internal|cushions?|pillows?|leaf|leaves|drawers?|shel(?:f|ves)|clearance|backrest|mattress|opening|door(?:way)?s?|canopy|cord|cable|base|apron|swatch|sample|weight|headboard|footboard|chaise|ottoman|room|viewing)\b/i';

/* every overall size written in these lines, best first: ['score', 'w', 'd', 'h', 'text'] */
function rc_sizes_in_lines(array $lines, string $kind, bool $strict = false): array {
  $part = '(?:\b(?:' . RC_LAB . ')(?![a-z])[\s:.\-]*)?' . RC_MEAS . '\s?(?:\(?(?:' . RC_LAB . ')\b\)?\.?)?';
  $seq = '/' . $part . '(?:\s*(?:x|by|,|\/)\s*' . $part . '){1,3}/i';
  $one = '/^(?<pre>(?:overall|product|total|assembled|item|full|approx\w*\.?)\s+)?(?<lab>width|depth|height|length|diameter|w|d|h|l)\s*(?:\((?<u>[a-z".]+)\))?\s*(?<sep>[:=\-]|\bis\b)?\s*(?<m>' . RC_MEAS . ')/i';
  $found = []; $axes = []; $axText = []; $ctx = ''; $age = 0; $wait = '';
  foreach ($lines as $line) {
    if ($line === '' || strlen($line) > 1500) continue;
    /* drop the metric copy in 84" (213 cm) x 36" (91 cm) */
    $line = (string)preg_replace('/(?<=[\d"])(\s?(?:in|inches|w|d|h|l)\b\.?)?\s*\([\d.,\sx"]+\s?(?:cm|mm|m|in|")[^)]{0,12}\)/i', '$1', $line);
    if ($wait !== '' && preg_match('/^' . RC_MEAS . '/i', $line)) $line = $wait . ' ' . $line;
    $wait = preg_match('/^(?:(?:overall|product|total|assembled|item)\s+)?(?:width|depth|height|length|diameter)\s*(?:\([a-z".]+\))?\s*:?$/i', $line) ? rtrim($line, ': ') . ':' : '';
    /* a heading such as "Shipping dimensions" or "Overall dimensions" covers the lines under it */
    if (strlen($line) < 60 && !preg_match('/\d/', $line)) {
      if (preg_match('/dimension|measurement|\bsize\b|specification/i', $line) || (preg_match(RC_NOT_OVERALL, $line) && preg_match('/:\s*$/', $line))) { $ctx = $line; $age = 0; }
      elseif (++$age > 10) $ctx = '';
      continue;
    }
    if (++$age > 12) $ctx = '';
    foreach (preg_split('/\s*[|;\x{2022}\x{00B7}]\s*/u', $line) ?: [] as $seg) {
      if (preg_match_all($seq, $seg, $mm, PREG_OFFSET_CAPTURE)) {
        $end = 0;
        foreach ($mm[0] as [$txt, $at]) {
          $before = substr($seg, $end, $at - $end); $end = $at + strlen($txt);
          $near = trim(substr($before, -70)); $after = substr($seg, $end, 24);
          /* text beside the size beats the heading above it */
          $where = preg_match('/overall|dimension|size|measure|\w{3,}/i', $near) ? $near : $ctx;
          if (preg_match(RC_NOT_OVERALL, $where) && !preg_match('/overall/i', $near)) continue;
          if (preg_match('/^\s*(?:pack|pieces|pcs|px|pixels|lbs?|kg|%|\$)/i', $after)) continue;
          preg_match_all('/(?:\b(' . RC_LAB . ')(?![a-z])[\s:.\-]*)?(' . RC_MEAS . ')\s?(?:\(?(' . RC_LAB . ')\b\)?)?/i', $txt, $ps, PREG_SET_ORDER);
          $vals = []; $units = [];
          foreach ($ps as $x) { [$v, $u] = rc_measure($x[2]); $vals[] = [rc_axis(($x[1] ?? '') !== '' ? $x[1] : ($x[3] ?? '')), $v, $u]; if ($u !== '') $units[] = $u; }
          $labeled = count(array_filter($vals, fn($v) => $v[0] !== ''));
          $talk = (bool)preg_match('/dimension|overall|size|measure/i', $near . ' ' . $ctx);
          if ($labeled < count($vals) && !preg_match('/\d[^,]*?(?:\bx\b|\bby\b|["\s]x\s|\dx\d)/i', $txt)) continue;
          if (!$units && !$talk && $labeled < 2) continue;
          if ($strict && $labeled < count($vals)) continue;
          $du = $units ? end($units) : 'in';
          $ax = []; $plain = [];
          foreach ($vals as [$a, $v, $u]) {
            $in = rc_inches($v, $u === '' ? $du : $u);
            /* 8 x 10 ft: a bare number takes feet too */
            if ($u === '' && $du === 'ft') $in = $v * 12;
            if ($a === '') $plain[] = $in; elseif (!isset($ax[$a])) $ax[$a] = $in;
          }
          $s = rc_wdh($ax, $plain, $kind);
          if (count($s) < 2 || !isset($s['w'])) continue;
          $found[] = $s + ['score' => ($labeled === count($vals) ? 3 : 0) + (preg_match('/overall/i', $near . ' ' . $ctx) ? 3 : 0) + ($talk ? 1 : 0) + (count($s) === 3 ? 1 : 0), 'text' => mb_substr(trim($txt), 0, 90)];
        }
        continue;
      }
      if (preg_match($one, trim($seg), $m) && (strlen($m['lab']) > 1 || $m['sep'] !== '')) {
        if (preg_match(RC_NOT_OVERALL, $ctx) && $m['pre'] === '') continue;
        [$v, $u] = rc_measure($m['m']);
        if ($u === '' && $m['u'] !== '') $u = str_starts_with(strtolower($m['u']), 'c') ? 'cm' : (str_starts_with(strtolower($m['u']), 'mm') ? 'mm' : 'in');
        if ($u === '' && !preg_match('/dimension|measure|size|specification/i', $ctx) && $m['sep'] === '') continue;
        $a = rc_axis($m['lab']); $rank = $m['pre'] !== '' ? 1 : 0;
        if (!isset($axes[$a]) || $rank > $axes[$a][1]) { $axes[$a] = [rc_inches($v, $u === '' ? 'in' : $u), $rank]; $axText[$a] = trim($m[0]); }
      }
    }
  }
  if (count($axes) >= 2 || isset($axes['dia'])) {
    $s = rc_wdh(array_map(fn($x) => $x[0], $axes), [], $kind);
    if (count($s) >= 2 && isset($s['w'])) $found[] = $s + ['score' => 3 + (count($s) === 3 ? 1 : 0) + (max(array_column($axes, 1)) ? 3 : 0), 'text' => mb_substr(implode(', ', $axText), 0, 90)];
  }
  /* stable: earlier on the page wins a tie */
  foreach ($found as $i => &$f) $f['i'] = $i; unset($f);
  usort($found, fn($a, $b) => $b['score'] <=> $a['score'] ?: $a['i'] <=> $b['i']);
  return $found;
}
function rc_kind(string $t): string {
  if (preg_match('/\b(rug|runner|carpet)s?\b/i', $t)) return 'rug';
  if (preg_match('/\b(bed|beds|daybed|crib|bunk)\b/i', $t)) return 'bed';
  if (preg_match('/\b(wall art|art print|print|canvas|poster|painting|mirror|sconce|tapestry|framed)\b/i', $t) && !preg_match('/floor mirror|\b(chair|sofa|table|pillow)\b/i', $t)) return 'wall';
  return '';
}

/* ====================== the page ====================== */
function rc_dom(string $html, string $type = ''): DOMDocument {
  $cs = '';
  if (preg_match('/charset=["\']?([\w-]+)/i', $type, $m) || preg_match('/<meta[^>]+charset=["\']?([\w-]+)/i', substr($html, 0, 4096), $m)) $cs = strtoupper($m[1]);
  if ($cs !== '' && !in_array($cs, ['UTF-8', 'UTF8'], true)) {
    $u = @iconv($cs, 'UTF-8//IGNORE', $html);
    if ($u !== false && $u !== '') $html = $u;
  } elseif (!mb_check_encoding($html, 'UTF-8')) $html = mb_convert_encoding($html, 'UTF-8', 'UTF-8');
  $prev = libxml_use_internal_errors(true);
  $d = new DOMDocument();
  $d->loadHTML('<?xml encoding="UTF-8">' . ($html === '' ? '<p></p>' : $html), LIBXML_NONET | LIBXML_COMPACT);
  libxml_clear_errors(); libxml_use_internal_errors($prev);
  return $d;
}
/* the visible text, one line per block; a table row or a term and its value share a line */
function rc_lines(DOMNode $root): array {
  $out = '';
  $walk = function (DOMNode $n) use (&$walk, &$out) {
    if ($n->nodeType === XML_TEXT_NODE) { $out .= preg_replace('/\s+/u', ' ', $n->nodeValue) ?? ''; return; }
    if ($n->nodeType !== XML_ELEMENT_NODE && $n->nodeType !== XML_HTML_DOCUMENT_NODE && $n->nodeType !== XML_DOCUMENT_NODE) return;
    $t = strtolower($n->nodeName);
    if (in_array($t, ['script', 'style', 'noscript', 'svg', 'template', 'nav', 'footer', 'select', 'head', 'iframe'], true)) return;
    if ($t === 'br') { $out .= "\n"; return; }
    $brk = in_array($t, ['p', 'div', 'li', 'ul', 'ol', 'tr', 'table', 'dt', 'dl', 'section', 'article', 'aside', 'main', 'header', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'details', 'summary', 'button', 'figure', 'body'], true);
    /* a p or div inside a cell must not split the row */
    if ($brk && in_array($t, ['p', 'div'], true) && $n->parentNode && in_array(strtolower($n->parentNode->nodeName), ['td', 'th', 'dd', 'dt'], true)) $brk = false;
    $out .= $brk ? "\n" : (in_array($t, ['td', 'th', 'dd', 'span', 'p', 'div', 'strong', 'b'], true) ? ' ' : '');
    foreach ($n->childNodes as $c) $walk($c);
    if ($t === 'th') $out .= ' ';
    if ($brk && $t !== 'dt') $out .= "\n";
  };
  $walk($root);
  return array_values(array_filter(array_map('rc_plain', explode("\n", $out)), fn($l) => $l !== ''));
}
function rc_text($v, int $max = 200): string {
  if (!is_scalar($v)) return '';
  $t = html_entity_decode(strip_tags((string)$v), ENT_QUOTES | ENT_HTML5, 'UTF-8');
  /* some stores encode twice */
  $t = html_entity_decode($t, ENT_QUOTES | ENT_HTML5, 'UTF-8');
  return mb_substr(trim((string)preg_replace('/\s+/u', ' ', $t)), 0, $max);
}
function rc_price($v): ?float {
  if (is_int($v) || is_float($v)) return $v > 0 ? round((float)$v, 2) : null;
  if (!is_string($v) || !preg_match('/\d[\d.,]*/', $v, $m)) return null;
  $t = rtrim($m[0], '.,');
  if (preg_match('/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/', $t) || preg_match('/^\d+,\d{1,2}$/', $t)) $t = str_replace(',', '.', str_replace('.', '', $t));
  else $t = str_replace(',', '', $t);
  $n = (float)$t;
  return $n > 0 ? round($n, 2) : null;
}
function rc_list($v): array { return is_array($v) ? (array_is_list($v) ? $v : [$v]) : ($v === null || $v === '' ? [] : [$v]); }
function rc_is_type(array $n, string $type): bool {
  foreach (rc_list($n['@type'] ?? null) as $t) if (is_string($t) && strcasecmp(preg_replace('#^.*[/:]#', '', $t), $type) === 0) return true;
  return false;
}
/* the first Product or ProductGroup in the page's JSON-LD */
function rc_ld_product(DOMXPath $x): ?array {
  $all = [];
  foreach ($x->query('//script[contains(translate(@type,"LDJSON","ldjson"),"ld+json")]') as $s) {
    $raw = trim($s->textContent);
    $j = json_decode($raw, true) ?? json_decode((string)preg_replace('/[\x00-\x1f]+/', ' ', $raw), true) ?? json_decode(html_entity_decode($raw, ENT_QUOTES, 'UTF-8'), true);
    if (is_array($j)) $all[] = $j;
  }
  $best = null;
  $walk = function ($n, int $depth) use (&$walk, &$best) {
    if (!is_array($n) || $depth > 6 || ($best && rc_is_type($best, 'ProductGroup'))) return;
    if (!array_is_list($n)) {
      if (rc_is_type($n, 'ProductGroup')) { $best = $n; return; }
      if (!$best && rc_is_type($n, 'Product') && !empty($n['name'])) { $best = $n; return; }
      foreach (['@graph', 'mainEntity', 'mainEntityOfPage', 'itemOffered'] as $k) if (isset($n[$k])) $walk($n[$k], $depth + 1);
      return;
    }
    foreach ($n as $c) $walk($c, $depth + 1);
  };
  foreach ($all as $j) $walk($j, 0);
  return $best;
}
/* [price, currency, is a starting price] */
function rc_ld_offer($offers): array {
  $low = null; $cur = ''; $n = 0; $from = false;
  foreach (rc_list($offers) as $o) {
    if (!is_array($o)) continue;
    $spec = rc_list($o['priceSpecification'] ?? null)[0] ?? [];
    $p = rc_price($o['price'] ?? null) ?? rc_price($o['lowPrice'] ?? null) ?? (is_array($spec) ? rc_price($spec['price'] ?? null) : null);
    if ($p === null && isset($o['offers'])) { [$p, $c2, $f2] = rc_ld_offer($o['offers']); $cur = $cur ?: $c2; $from = $from || $f2; }
    if ($p === null) continue;
    if (isset($o['highPrice'], $o['lowPrice']) && rc_price($o['highPrice']) > $p) $from = true;
    $cur = $cur ?: strtoupper(rc_text($o['priceCurrency'] ?? (is_array($spec) ? $spec['priceCurrency'] ?? '' : ''), 3));
    if ($low !== null && abs($p - $low) > 0.001) $from = true;
    $low = $low === null ? $p : min($low, $p); $n++;
  }
  return [$low, $cur, $from];
}
function rc_ld_images($v, string $base): array {
  $out = [];
  foreach (rc_list($v) as $i) {
    $u = is_string($i) ? $i : (is_array($i) ? ($i['contentUrl'] ?? $i['url'] ?? '') : '');
    if (is_string($u) && $u !== '') $out[] = rc_abs_url($u, $base);
  }
  return array_filter($out);
}
/* width, depth and height given as data */
function rc_ld_size(array $n, string $kind): array {
  $ax = [];
  $props = [];
  foreach (['width' => 'w', 'depth' => 'd', 'height' => 'h', 'length' => 'l'] as $k => $a) if (isset($n[$k])) $props[$a] = $n[$k];
  foreach (rc_list($n['additionalProperty'] ?? null) as $p) {
    if (!is_array($p)) continue;
    $nm = rc_text($p['name'] ?? '', 60);
    if (preg_match('/^(?:overall |product |item |assembled )?(width|depth|height|length|diameter)\b/i', $nm, $m) && !preg_match(RC_NOT_OVERALL, $nm)) {
      $a = rc_axis($m[1]);
      if (!isset($props[$a])) $props[$a] = is_scalar($p['value'] ?? null) ? $p['value'] . (preg_match('/\((in|cm|mm)\w*\.?\)/i', $nm, $u) ? ' ' . $u[1] : '') : $p;
    }
  }
  foreach ($props as $a => $v) {
    $unit = '';
    if (is_array($v)) {
      $v = rc_list($v)[0];
      if (is_array($v)) {
        $code = strtoupper(rc_text($v['unitCode'] ?? $v['unitText'] ?? '', 20));
        $unit = ['CMT' => 'cm', 'CM' => 'cm', 'MMT' => 'mm', 'MM' => 'mm', 'MTR' => 'm', 'M' => 'm', 'FOT' => 'ft', 'FT' => 'ft', 'INH' => 'in', 'IN' => 'in'][$code] ?? '';
        $v = $v['value'] ?? '';
      }
    }
    if (!is_scalar($v)) continue;
    [$val, $u] = rc_measure(rc_plain((string)$v));
    if ($val <= 0) continue;
    $unit = $u !== '' ? $u : $unit;
    $ax[$a] = $unit === 'ft' && $u === '' ? $val * 12 : rc_inches($val, $unit);
  }
  if (count($ax) < 2) return [];
  $s = rc_wdh($ax, [], $kind);
  return count($s) >= 2 && isset($s['w']) ? $s + ['score' => 5, 'text' => 'product data'] : [];
}
function rc_shopify_photo(string $u): string {
  if (!preg_match('#//cdn\.shopify\.com/|/cdn/shop/#', $u)) return $u;
  $u = (string)preg_replace('/([?&])(?:width|height|crop)=[^&]*/', '$1', $u);
  $u = rtrim((string)preg_replace('/&&+/', '&', str_replace('?&', '?', $u)), '?&');
  return $u . (str_contains($u, '?') ? '&' : '?') . 'width=1400';
}

/* $shop: the store's Shopify product data, when it has any */
function rc_product_parse(string $html, string $url, string $type = '', ?array $shop = null): array {
  $dom = rc_dom($html, $type); $x = new DOMXPath($dom);
  $meta = function (string ...$keys) use ($x): string {
    foreach ($keys as $k) foreach ($x->query('//meta[@property="' . $k . '" or @name="' . $k . '" or @itemprop="' . $k . '"]/@content') as $a) if (trim($a->nodeValue) !== '') return rc_text($a->nodeValue, 600);
    return '';
  };
  $ld = rc_ld_product($x) ?? [];
  $kids = array_values(array_filter(rc_list($ld['hasVariant'] ?? null), fn($v) => is_array($v) && !empty($v['name'] ?? $v['sku'] ?? null)));
  $host = preg_replace('/^www\./', '', (string)parse_url($url, PHP_URL_HOST));
  parse_str((string)parse_url($url, PHP_URL_QUERY), $query);
  $site = $meta('og:site_name');

  /* name, without the store's name on the end */
  $h1 = $x->query('//h1')->item(0);
  $name = rc_text($shop['title'] ?? '') ?: rc_text($ld['name'] ?? '') ?: $meta('og:title', 'twitter:title') ?: ($h1 ? rc_text($h1->textContent) : '');
  if ($site !== '') $name = (string)preg_replace('/\s*[|\x{2013}\x{2014}\-:]\s*' . preg_quote($site, '/') . '\s*$/iu', '', $name);
  $brandLd = $ld['brand'] ?? $ld['manufacturer'] ?? '';
  if (is_array($brandLd)) $brandLd = rc_list($brandLd)[0]['name'] ?? '';
  $brand = rc_text($brandLd, 60) ?: rc_text($shop['vendor'] ?? '', 60) ?: $meta('product:brand', 'og:brand') ?: $site;
  $cat = $ld['category'] ?? '';
  if (is_array($cat)) $cat = $cat['name'] ?? ($cat[0] ?? '');
  $cat = rc_text($shop['type'] ?? '', 120) ?: rc_text($cat, 200);
  $cat = trim((string)preg_replace('#^.*[>/]#', '', $cat));
  $kind = rc_kind($name . ' ' . $cat);

  /* price */
  [$price, $cur, $from] = rc_ld_offer($ld['offers'] ?? null);
  if ($price === null && $kids) [$price, $cur, $from] = rc_ld_offer(array_merge(...array_map(fn($k) => rc_list($k['offers'] ?? null), $kids)));
  if ($price === null) $price = rc_price($meta('product:sale_price:amount', 'product:price:amount', 'og:price:amount', 'price'));
  if ($cur === '') $cur = strtoupper(substr($meta('product:price:currency', 'og:price:currency', 'priceCurrency'), 0, 3));
  if ($cur === '' && preg_match('/Shopify\.currency\s*=\s*\{"active":"([A-Z]{3})"/', $html, $m)) $cur = $m[1];

  $photos = rc_ld_images($ld['image'] ?? null, $url);
  $og = $meta('og:image:secure_url', 'og:image', 'twitter:image');
  if ($og !== '') $photos[] = rc_abs_url($og, $url);
  $sku = rc_text($ld['sku'] ?? '', 60) ?: rc_text($ld['mpn'] ?? '', 60);
  $mat = fn(array $n) => array_values(array_unique(array_filter([rc_text(is_array($n['color'] ?? '') ? implode(', ', array_filter($n['color'], 'is_scalar')) : $n['color'] ?? '', 60), rc_text(is_array($n['material'] ?? '') ? implode(', ', array_filter($n['material'], 'is_scalar')) : $n['material'] ?? '', 80)])));
  $finish = $mat($ld);

  /* ---------- options: sizes, colors, fabrics ---------- */
  $vars = []; $pick = null;
  $lineSize = function (string $t, string $k) { $s = rc_sizes_in_lines(['Size: ' . rc_plain($t)], $k); return $s ? array_intersect_key($s[0], ['w' => 1, 'd' => 1, 'h' => 1]) : []; };
  if ($shop && is_array($shop['variants'] ?? null)) {
    $sPhotos = array_values(array_filter(array_map(fn($i) => is_string($i) ? rc_abs_url($i, $url) : '', $shop['images'] ?? [])));
    if ($sPhotos) $photos = $sPhotos;
    foreach (array_slice($shop['variants'], 0, 150) as $v) {
      if (!is_array($v)) continue;
      $t = rc_text($v['title'] ?? '', 120);
      $img = is_array($v['featured_image'] ?? null) ? rc_abs_url((string)($v['featured_image']['src'] ?? ''), $url) : '';
      $vars[] = ['id' => (string)($v['id'] ?? ''), 'title' => $t === 'Default Title' ? '' : $t, 'price' => isset($v['price']) && is_numeric($v['price']) && $v['price'] > 0 ? round($v['price'] / 100, 2) : null,
        'sku' => rc_text($v['sku'] ?? '', 60), 'photo' => $img, 'url' => preg_replace('/[?#].*$/', '', $url) . '?variant=' . rawurlencode((string)($v['id'] ?? ''))] + ['size' => $lineSize($t, $kind)];
      if ((string)($query['variant'] ?? '') === (string)($v['id'] ?? '-')) $pick = count($vars) - 1;
      elseif ($pick === null && !isset($query['variant']) && !empty($v['available'])) $pick = count($vars) - 1;
    }
  } elseif (($form = $x->query('//form[@data-product_variations]')->item(0)) && is_array($wv = json_decode($form->getAttribute('data-product_variations'), true))) {
    $unit = preg_match('/woocommerce-product-attributes-item--dimensions.{0,400}?\b(cm|mm|in|m)\b\s*</is', $html, $m) ? strtolower($m[1]) : '';
    foreach (array_slice($wv, 0, 150) as $v) {
      if (!is_array($v)) continue;
      $t = implode(' / ', array_filter(array_map(fn($a) => ucwords(str_replace('-', ' ', rc_text($a, 60))), array_filter((array)($v['attributes'] ?? []), 'is_scalar'))));
      $s = []; $dm = $v['dimensions'] ?? null;
      $dh = rc_plain(rc_text($v['dimensions_html'] ?? '', 90));
      if ($dh !== '' && preg_match('/\d/', $dh)) $s = rc_woo_size($dh, $kind);
      elseif (is_array($dm) && !empty($dm['length']) && !empty($dm['width'])) $s = rc_woo_size($dm['length'] . ' x ' . $dm['width'] . (!empty($dm['height']) ? ' x ' . $dm['height'] : '') . ' ' . ($unit ?: 'in'), $kind);
      $vars[] = ['id' => (string)($v['variation_id'] ?? ''), 'title' => mb_substr($t, 0, 120), 'price' => rc_price($v['display_price'] ?? null), 'sku' => rc_text($v['sku'] ?? '', 60),
        'photo' => rc_abs_url((string)($v['image']['full_src'] ?? $v['image']['url'] ?? ''), $url), 'url' => $url, 'size' => $s ?: $lineSize($t, $kind)];
    }
  } elseif ($kids) {
    foreach (array_slice($kids, 0, 150) as $k) {
      [$p, $c2] = rc_ld_offer($k['offers'] ?? null); $cur = $cur ?: $c2;
      $t = rc_text($k['name'] ?? '', 200);
      /* "Harper Sofa - Ivory / 84 in" becomes "Ivory / 84 in" */
      if ($name !== '' && stripos($t, $name) === 0) $t = trim(substr($t, strlen($name)), " -/|:,");
      $ku = rc_abs_url((string)(rc_list($k['offers'] ?? null)[0]['url'] ?? $k['url'] ?? ''), $url) ?: $url;
      $vs = rc_ld_size($k, $kind); unset($vs['score'], $vs['text']);
      $vars[] = ['id' => rc_text($k['sku'] ?? '', 60), 'title' => mb_substr($t ?: implode(' / ', $mat($k)), 0, 120), 'price' => $p, 'sku' => rc_text($k['sku'] ?? '', 60),
        'photo' => array_values(rc_ld_images($k['image'] ?? null, $url))[0] ?? '', 'url' => $ku, 'size' => $vs ?: $lineSize($t, $kind)];
      if (parse_url($ku, PHP_URL_QUERY) && parse_url($ku, PHP_URL_QUERY) === parse_url($url, PHP_URL_QUERY)) $pick = count($vars) - 1;
    }
  }
  if ($vars) {
    $pick ??= 0;
    $v = $vars[$pick];
    if ($v['price'] !== null) { $price = $v['price']; $from = false; }
    if ($v['sku'] !== '') $sku = $v['sku'];
    if ($v['photo'] !== '') array_unshift($photos, $v['photo']);
    if ($v['title'] !== '') $finish = [$v['title']];
  }
  if (count($vars) < 2) $vars = [];

  /* ---------- size ---------- */
  $sizes = [];
  $one = rc_ld_size($ld, $kind); if ($one) $sizes[] = $one;
  $woo = $x->query('//*[contains(@class,"woocommerce-product-attributes-item--dimensions")]//*[contains(@class,"__value")] | //td[contains(concat(" ",@class," ")," product_dimensions ")]')->item(0);
  if ($woo && ($s = rc_woo_size(rc_plain($woo->textContent), $kind))) $sizes[] = $s + ['score' => 4, 'text' => rc_plain($woo->textContent)];
  if (!empty($shop['description']) && is_string($shop['description'])) $sizes = array_merge($sizes, rc_sizes_in_lines(rc_lines(rc_dom($shop['description'])), $kind));
  $body = $dom->getElementsByTagName('body')->item(0);
  if ($body) $sizes = array_merge($sizes, rc_sizes_in_lines(rc_lines($body), $kind));
  if (is_string($ld['description'] ?? null)) $sizes = array_merge($sizes, rc_sizes_in_lines(rc_lines(rc_dom($ld['description'])), $kind));
  $sizes = array_merge($sizes, rc_sizes_in_lines(['Size: ' . rc_plain($name)], $kind));
  if (!$sizes) {
    /* pages drawn by script keep their text inside data: only sizes with every side labeled count here */
    $raw = '';
    foreach ($x->query('//script[not(@src)]') as $s) if (strlen($raw) < 2000000 && preg_match('/\d\s*(?:\\\\*"|in\b|\\\\u201d|\x{201D}|cm)?\s*[WDHLwdhl]\b/u', $s->textContent)) $raw .= $s->textContent . "\n";
    if ($raw !== '') {
      $raw = (string)preg_replace_callback('/\\\\+u([0-9a-f]{4})/i', fn($m) => mb_chr((int)hexdec($m[1]), 'UTF-8') ?: ' ', $raw);
      $raw = strip_tags(str_replace(['<', '\\n', '\\"', '","', '\\/'], ["\n<", "\n", '"', "\n", '/'], $raw));
      $sizes = rc_sizes_in_lines(array_map(fn($l) => mb_substr(rc_plain($l), 0, 1400), explode("\n", $raw)), $kind, true);
    }
  }
  foreach ($sizes as $i => &$s) $s['i'] = $i; unset($s);
  usort($sizes, fn($a, $b) => $b['score'] <=> $a['score'] ?: $a['i'] <=> $b['i']);
  $size = $sizes[0] ?? null; $many = false;
  foreach ($sizes as $s) if ($size && $s['score'] === $size['score'] && (abs($s['w'] - $size['w']) > 1 || (isset($s['d'], $size['d']) && abs($s['d'] - $size['d']) > 1))) $many = true;
  /* the chosen option's own size wins, and keeps a height found on the page */
  $vsize = $vars[$pick]['size'] ?? [];
  if (count($vsize) >= 2) {
    $size = $vsize + ($size && isset($size['h']) && !$many ? ['h' => $size['h']] : []) + ['text' => $vars[$pick]['title']]; $many = false;
  }

  /* photos: absolute, one of each, a sensible size */
  $seen = []; $pics = [];
  foreach ($photos as $p) {
    if ($p === '' || !preg_match('#^https?://#i', $p) || preg_match('/\.svg(\?|$)/i', $p)) continue;
    $p = rc_shopify_photo((string)preg_replace('#^http://#i', 'https://', $p));
    $k = preg_replace('/[?#].*$/', '', $p);
    if (isset($seen[$k])) continue;
    $seen[$k] = 1; $pics[] = $p;
    if (count($pics) >= 10) break;
  }
  foreach ($vars as &$v) if ($v['photo'] !== '') $v['photo'] = rc_shopify_photo((string)preg_replace('#^http://#i', 'https://', $v['photo'])); unset($v);

  $isProduct = $shop || $ld || $price !== null || preg_match('/product/i', $meta('og:type'));
  return [
    'found' => $isProduct && $name !== '', 'name' => mb_substr($name, 0, 80), 'brand' => $brand, 'site' => $host, 'category' => mb_substr($cat, 0, 80), 'url' => $url,
    'price' => $price, 'currency' => $cur ?: 'USD', 'price_from' => $from, 'sku' => $sku, 'finish' => mb_substr(implode(', ', $finish), 0, 140), 'photos' => $pics,
    'w' => $size['w'] ?? null, 'd' => $size['d'] ?? null, 'h' => $size['h'] ?? null, 'size_text' => $size['text'] ?? '', 'many_sizes' => $many,
    'variants' => array_map(fn($v) => ['size' => (object)$v['size']] + $v, $vars), 'variant' => $vars ? $pick : null,
  ];
}
/* WooCommerce writes length x width x height, and length is the long side */
function rc_woo_size(string $t, string $kind): array {
  if (!preg_match_all('/' . RC_NUM . '/', $t, $m) || count($m[0]) < 2) return [];
  $u = preg_match('/\b(cm|mm|in|m|yd)\b/i', $t, $um) ? strtolower($um[1]) : 'in';
  $v = array_map(fn($n) => $u === 'yd' ? rc_number($n) * 36 : rc_inches(rc_number($n), $u), $m[0]);
  if ($kind === 'wall') return rc_wdh([], array_slice($v, 0, 3), 'wall');
  return rc_wdh(['l' => $v[0], 'w' => $v[1]] + (isset($v[2]) ? ['h' => $v[2]] : []), [], $kind);
}

/* ====================== routes ====================== */
function route_product_read(): void {
  $u = rc_need_member(); $b = rc_body();
  foreach (['curl', 'dom', 'mbstring'] as $e) if (!extension_loaded($e)) rc_fail(503, 'not_configured', 'The server is missing PHP ' . $e . ', which reading links needs.');
  $url = trim(is_string($b['url'] ?? null) ? $b['url'] : '');
  if ($url !== '' && !preg_match('#^[a-z][a-z0-9+.-]*:#i', $url)) $url = 'https://' . $url;
  if (!rc_url_parts($url)) rc_fail(400, 'bad_url', 'Paste the full address of a product page, starting with https://');
  $key = 'read:' . $u['id'];
  rc_guard([[$key, 150, 900]]); rc_strike($key);
  $deadline = microtime(true) + 22;
  $r = rc_fetch($url, 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5', RC_PAGE_MAX, true, $deadline);
  $host = preg_replace('/^www\./', '', (string)parse_url($r['url'], PHP_URL_HOST));
  $byHand = ' The link is kept, so you can fill in the rest by hand.';
  if ($r['ok'] && rc_is_challenge($r['body'])) { $r['ok'] = false; $r['why'] = 'blocked'; }
  if (!$r['ok']) {
    $msg = [
      'bad_url' => 'That link does not lead to a public web page.', 'no_host' => 'There is no site at ' . $host . '. Check the link.',
      'blocked' => $host . ' does not let other apps read its pages.' . $byHand, 'gone' => $host . ' says that page no longer exists.',
      'timeout' => $host . ' took too long to answer. Try again in a minute.',
    ][$r['why']] ?? $host . ' could not be read right now.' . $byHand;
    rc_fail(422, $r['why'], $msg);
  }
  if ($r['type'] !== '' && !preg_match('#html|xml|text/plain#', $r['type'])) rc_fail(422, 'not_page', 'That link is a file, not a product page.');
  /* keep the product link, drop ad tracking */
  $r['url'] = rtrim((string)preg_replace(['/#.*$/', '/(?<=[?&])(?:utm_\w+|gclid|gbraid|wbraid|fbclid|msclkid|srsltid|mc_[ce]id|_pos|_sid|_ss)=[^&]*&?/'], '', $r['url']), '?&');
  $shop = null;
  if (preg_match('#/products/([^/?\#]+)#', (string)parse_url($r['url'], PHP_URL_PATH), $m) && preg_match('#cdn\.shopify\.com|/cdn/shop/|Shopify\.#', $r['body'])) {
    $p = parse_url($r['url']);
    $j = rc_fetch($p['scheme'] . '://' . $p['host'] . '/products/' . $m[1] . '.js', 'application/json,*/*;q=0.5', RC_PAGE_MAX, false, $deadline);
    $d = $j['ok'] ? json_decode($j['body'], true) : null;
    if (is_array($d) && !empty($d['title']) && is_scalar($d['title'])) $shop = $d;
  }
  $out = rc_product_parse($r['body'], $r['url'], $r['type'], $shop);
  if (!$out['found']) rc_fail(422, 'no_product', 'No product was found on that page. Open the product itself on ' . $host . ' and copy that link.');
  unset($out['found']);
  rc_json(['product' => $out]);
}
/* a product photo, copied through the server because most stores do not let a browser read their images */
function route_product_photo(): void {
  $u = rc_need_member(); $b = rc_body();
  $url = trim(is_string($b['url'] ?? null) ? $b['url'] : '');
  if (!rc_url_parts($url)) rc_fail(400, 'bad_url', 'That photo link is not a public web address.');
  $key = 'photo:' . $u['id'];
  rc_guard([[$key, 1500, 900]]); rc_strike($key);
  $r = rc_fetch($url, 'image/webp,image/png,image/jpeg,image/*;q=0.8', RC_MAX_MEDIA, false, microtime(true) + 18);
  if (!$r['ok']) rc_fail(422, $r['why'], 'That photo could not be copied.');
  $mime = (new finfo(FILEINFO_MIME_TYPE))->buffer($r['body']) ?: '';
  if (!in_array($mime, RC_PHOTO_MIMES, true)) rc_fail(422, 'not_photo', 'That link is not a photo.');
  header('Content-Type: ' . $mime);
  header("Content-Security-Policy: sandbox; default-src 'none'");
  header('Content-Length: ' . strlen($r['body']));
  echo $r['body'];
  exit;
}
