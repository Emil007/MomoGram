<?php
// MomoGram server: accounts, synced saves and a shared shelf of puzzle packs for one household.
// One file, no dependencies. Needs PHP 7.4+ with PDO (MySQL/MariaDB or SQLite). Settings: config.php.
declare(strict_types=1);

const API_VERSION = 2;
const RATING_VERSION = 3; // game/rating.ts RATING.version: rated solves of other versions don't count
const PART_MAX = 8 * 1024 * 1024; // the app uploads packs in 4 MB parts (below the usual post_max_size)
const PACK_MAX = 512 * 1024 * 1024; // one pack on the server (zip or split). Local folder import is not this.
const BLOB_MAX = 256 * 1024 * 1024; // one shared file (music, pictures)
const META_MAX = 512 * 1024;
const JSON_MAX = 32 * 1024 * 1024;
const ASSETS_MAX = 4000;
const MAX_USERS = 10;
const SAVE_MAX = 32 * 1024 * 1024; // one player's save (progress, boards, settings): far below this // one household or a few friends: high scores and layouts are made for up to ten players

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Momo-Token, X-Momo-Gzip');
header('Access-Control-Max-Age: 86400');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

$cfg = require __DIR__ . '/config.php';

/** every mode (store.ts ALL_MODES): a puzzle's id in a mode ends in "@<mode>"; the clue-variant modes have a letter
 *  in the packs' "modes" (game/mode-check.ts) */
const MODES = ['normal', 'mega', 'color', 'torus', 'sigma', 'shuffle', 'zebra', 'joker', 'duo', 'enigma'];
const MODE_LETTER = ['color' => 'c', 'torus' => 't', 'sigma' => 'g', 'shuffle' => 's', 'zebra' => 'z', 'joker' => 'j', 'duo' => 'd', 'enigma' => 'e'];
const MODE_RE = '/@(mega|color|torus|sigma|shuffle|zebra|joker|duo|enigma)$/';
/** which game a puzzle id belongs to: the plain one, or a mode's ("@mega", "@sigma", …) */
function modeOf(string $id): string { return preg_match(MODE_RE, $id, $mm) ? $mm[1] : 'normal'; }

function out($data, int $code = 200): void {
  http_response_code($code);
  // the server's clock: the app uses it, so devices with a wrong clock can't win every merge
  if (is_array($data)) $data['now'] = gmdate('Y-m-d\TH:i:s\Z') ;
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}
function fail(string $error, int $code = 400, array $extra = []): void { out(['error' => $error] + $extra, $code); }
function body(): array { $b = json_decode((string)file_get_contents('php://input'), true); return is_array($b) ? $b : []; }

// details go to the server's error log only, never to the app
// warnings and notices never go into the answer (they'd break the JSON); a fatal error (memory, time) still answers
ini_set('display_errors', '0');
register_shutdown_function(function () {
  $e = error_get_last();
  if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
    error_log('momogram: ' . $e['message'] . ' in ' . $e['file'] . ':' . $e['line']);
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); echo '{"error":"server"}'; }
  }
});
set_exception_handler(function (Throwable $e) { error_log('momogram: ' . $e); fail('server', 500); });

// ---- database (tables are made on first use) ----
// everything lives in a randomly named folder inside data_dir, so nothing can be fetched by guessing its address
// even where the host ignores .htaccess (nginx only)
// server/data only when it holds an install from before 0.48 (the folder itself ships with the app, for its .htaccess)
$base = rtrim(str_replace('\\', '/', (string)($cfg['data_dir'] ?? (is_file(__DIR__ . '/data/key.php') ? __DIR__ . '/data' : dirname(__DIR__, 2) . '/momogram-data'))), '/');
// paths go to the server's error log only, never to the app
if (!is_dir($base) && !@mkdir($base, 0770, true)) { error_log("momogram: can't create $base"); fail('setup', 500); }
if (!is_file("$base/.htaccess")) @file_put_contents("$base/.htaccess", "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
if (!is_file("$base/web.config")) @file_put_contents("$base/web.config", "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<configuration><system.webServer><security><authorization><remove users=\"*\" roles=\"\" verbs=\"\" /><add accessType=\"Deny\" users=\"*\" /></authorization></security></system.webServer></configuration>\n");
if (!is_file("$base/key.php")) {
  if (@file_put_contents("$base/key.php", "<?php return '" . bin2hex(random_bytes(16)) . "';\n") === false) { error_log("momogram: $base is not writable"); fail('setup', 500); }
  // warned once, when the data folder is set up (not on every request)
  $doc = realpath((string)($_SERVER['DOCUMENT_ROOT'] ?? ''));
  $here = realpath($base);
  if ($doc && $here) {
    $d = rtrim(strtolower(str_replace('\\', '/', $doc)), '/');
    $h = strtolower(str_replace('\\', '/', $here));
    if ($h === $d || strpos($h, $d . '/') === 0) error_log('momogram: data_dir is inside the web root (' . $here . '). Move it outside httpdocs.');
  }
}
$dataDir = $base . '/' . (require "$base/key.php");
if (!is_dir("$dataDir/packs")) @mkdir("$dataDir/packs", 0770, true);
// the files of packs, stored once by their SHA-1 (the same title song in nine packs is one file here)
if (!is_dir("$dataDir/blobs")) @mkdir("$dataDir/blobs", 0770, true);
if (!is_file("$base/index.php")) @file_put_contents("$base/index.php", "<?php http_response_code(403);\n");
$dsn = ($cfg['dsn'] ?? '') !== '' ? $cfg['dsn'] : "sqlite:$dataDir/momogram.sqlite";
$db = new PDO($dsn, $cfg['user'] ?? '', $cfg['password'] ?? '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$mysql = $db->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
if (!$mysql) {
  // WAL: reading and writing don't wait for each other (several players syncing at once); a short wait instead of
  // an error when the file is busy. Freed pages are given back now and then (every sync rewrites a whole save).
  $db->exec('PRAGMA busy_timeout = 5000');
  if (strtolower((string)$db->query('PRAGMA journal_mode')->fetchColumn()) !== 'wal') $db->query('PRAGMA journal_mode = WAL');
  $db->exec('PRAGMA synchronous = NORMAL');
  if ((int)$db->query('PRAGMA auto_vacuum')->fetchColumn() !== 2) {
    // once: switch to incremental vacuum (takes effect with a VACUUM, which also gives back what is free now)
    $db->exec('PRAGMA auto_vacuum = INCREMENTAL');
    try { $db->exec('VACUUM'); } catch (Throwable $e) { error_log('momogram: VACUUM ' . $e->getMessage()); }
  } elseif (mt_rand(1, 50) === 1 && (int)$db->query('PRAGMA freelist_count')->fetchColumn() > 256) {
    $db->exec('PRAGMA incremental_vacuum');
  }
}
$ai = $mysql ? 'INTEGER PRIMARY KEY AUTO_INCREMENT' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
$big = $mysql ? 'LONGTEXT' : 'TEXT';
$tail = $mysql ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4' : '';
foreach ([
  "CREATE TABLE IF NOT EXISTS momo_users (id $ai, name VARCHAR(64) NOT NULL UNIQUE, pass VARCHAR(255) NOT NULL, admin INTEGER NOT NULL DEFAULT 0, created VARCHAR(32) NOT NULL)$tail",
  "CREATE TABLE IF NOT EXISTS momo_tokens (hash CHAR(64) PRIMARY KEY, user_id INTEGER NOT NULL, created VARCHAR(32) NOT NULL, used VARCHAR(32) NOT NULL)$tail",
  "CREATE TABLE IF NOT EXISTS momo_saves (user_id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, data $big NOT NULL, updated VARCHAR(32) NOT NULL)$tail",
  "CREATE TABLE IF NOT EXISTS momo_packs (pack_id VARCHAR(190) PRIMARY KEY, file VARCHAR(80) NOT NULL, meta $big NOT NULL, size BIGINT NOT NULL, user_id INTEGER NOT NULL, updated VARCHAR(32) NOT NULL)$tail",
  "CREATE TABLE IF NOT EXISTS momo_uploads (id CHAR(32) PRIMARY KEY, pack_id VARCHAR(190) NOT NULL, meta $big NOT NULL, user_id INTEGER NOT NULL, parts INTEGER NOT NULL, created VARCHAR(32) NOT NULL)$tail",
  "CREATE TABLE IF NOT EXISTS momo_fails (ip VARCHAR(64) NOT NULL, at INTEGER NOT NULL)$tail",
] as $sql) $db->exec($sql);
// packs stored as pack.json + files by hash ("split") instead of one zip: their file list (name, hash, size, music)
try { $db->exec("ALTER TABLE momo_packs ADD COLUMN assets $big"); } catch (Throwable $e) { /* there already */ }
// an admin can lock an account: it can't log in or sync until unlocked (its progress stays)
try { $db->exec('ALTER TABLE momo_users ADD COLUMN locked INTEGER NOT NULL DEFAULT 0'); } catch (Throwable $e) { /* there already */ }

/**
 * The daily puzzles of a date for some modes: 5 per size (5×5, 10×10, 15×15, bigger), drawn from the packs on this
 * server (not the ones made in the editor), the same for everyone. Only where each one is (pack, folder, puzzle), its
 * size and the game's name are sent: the app plays it from its own copy of the pack (and offers the download when it
 * doesn't have it). Which puzzles a mode plays: the letters the importer wrote into the pack ("modes": c Colour,
 * t Torus, …); a pack from an older app has none, then the Torus marks and the colour pictures.
 * Memory: per puzzle one number (where it is), two bytes (its size) and 16 (a fingerprint of its picture, so the same
 * picture isn't drawn twice); the modes only hold numbers. A copy per mode of each puzzle ran out of memory.
 */
/**
 * A daily puzzle's par time in seconds before the mode's factor (game/rating.ts parOf, the same numbers): from the
 * import's raw difficulty, so a new formula needs no new import. null when the pack has no such numbers.
 */
function dailyPar(string $hard, int $i, int $area, bool $torus): ?float {
  $passes = ord($hard[6 * $i]); $logic = ord($hard[6 * $i + 1]); $tp = ord($hard[6 * $i + 2]);
  $filled = unpack('V', substr($hard, 6 * $i + 3, 3) . "\0")[1];
  if ($torus) { if ($tp === 255) return null; $passes = $tp; $logic = 1; }
  if ($passes === 255) return null;
  $v = 0.095 * max(1, $filled) ** 1.0 * max(1, $area - $filled) ** 0.18 * max(1, $passes) ** 1.6 * ($logic ? 1 : 2.35) * ($torus ? 1.3 : 1);
  return round(max(5, $v), 1);
}
function dailyDraw(string $dataDir, string $date, array $modes, bool $mix = false): array {
  @ini_set('memory_limit', '512M'); @set_time_limit(120);
  $packs = [];                  // number → [pack id, title, importer's letters]
  $where = [];                  // puzzle number → pack << 40 | level << 20 | place
  $levels = [];                 // pack number → level number → level id; puzzle ids alike
  $dims = ''; $prints = ''; $hard = '';  // per puzzle: size, picture, and how hard (6 bytes, see par below)
  $pool = [];
  foreach ($modes as $m) $pool[$m] = [5 => [], 10 => [], 15 => [], 0 => []];
  // in the same order on SQLite and MySQL (their sorting of letter case differs)
  $rows = q('SELECT pack_id, file FROM momo_packs')->fetchAll();
  usort($rows, fn($a, $b) => strcmp((string)$a['pack_id'], (string)$b['pack_id']));
  foreach ($rows as $r) {
    if (strncmp((string)$r['pack_id'], 'my-', 3) === 0) continue;
    $f = "$dataDir/packs/{$r['file']}";
    $json = null;
    if (substr($f, -5) === '.json') $json = @file_get_contents($f);
    elseif (class_exists('ZipArchive')) { $z = new ZipArchive(); if ($z->open($f) === true) { $json = $z->getFromName('pack.json'); $z->close(); } }
    $pk = $json ? json_decode($json, true) : null;
    unset($json);
    if (!is_array($pk) || !is_array($pk['levels'] ?? null)) continue;
    $letters = is_array($pk['modeGen'] ?? null);
    $pi = count($packs); $packs[] = [(string)$r['pack_id'], $pk['title'] ?? null, $letters];
    foreach ($pk['levels'] as $li => $lv) {
      // (a list: a broken pack with named keys, or more than a million puzzles in a folder, is skipped)
      if (!is_int($li) || $li >= 1 << 20 || !is_array($lv['puzzles'] ?? null)) continue;
      foreach ($lv['puzzles'] as $zi => $pz) {
        if (!is_int($zi) || $zi >= 1 << 20) continue;
        $rows = $pz['rows'] ?? null;
        if (!is_array($rows) || !$rows) continue;
        $w = 0; $any = false; $filled = 0;
        foreach ($rows as $row) { if (!is_string($row)) continue 2; $w = max($w, strlen($row)); $n = substr_count($row, '#'); $filled += $n; if ($n) $any = true; }
        if (!$any) continue;
        $mx = max($w, count($rows));
        $b = $mx <= 5 ? 5 : ($mx <= 10 ? 10 : ($mx <= 15 ? 15 : 0));
        $ml = (string)($pz['modes'] ?? '');
        $plain = empty($pz['megaOnly']) && empty($pz['colorOnly']);
        $idx = -1;
        foreach ($modes as $m) {
          // which puzzles a mode plays (app.ts megaView / colorView / torusView)
          if ($m === 'normal') $ok = $plain;
          elseif ($m === 'mega') $ok = empty($pz['colorOnly']);
          elseif ($m === 'color') $ok = $letters ? strpos($ml, 'c') !== false : (empty($pz['megaOnly']) && is_array($pz['color'] ?? null));
          elseif ($m === 'torus') $ok = $letters ? strpos($ml, 't') !== false : ($plain && is_string($pz['torus'] ?? null) && strncmp($pz['torus'], '1+', 2) === 0);
          // the clue variants: only packs whose importer marked them
          else $ok = $plain && $letters && strpos($ml, MODE_LETTER[$m]) !== false;
          if (!$ok) continue;
          if ($idx < 0) {
            $idx = count($where); $where[] = ($pi << 40) | ($li << 20) | $zi;
            $levels[$pi][$li] = (string)($lv['id'] ?? ''); $levels[$pi]["$li/$zi"] = (string)($pz['id'] ?? '');
            $dims .= chr(min(255, $w)) . chr(min(255, count($rows)));
            $prints .= md5(implode('/', $rows), true);
            // the import's raw difficulty (PackPuzzle.dr): line passes, solved by lines alone, torus passes; 255: unknown
            $dr = is_array($pz['dr'] ?? null) ? $pz['dr'] : [];
            $hard .= chr(isset($dr[0]) && is_int($dr[0]) ? max(0, min(254, $dr[0])) : 255) . chr(!empty($dr[1]) ? 1 : 0)
              . chr(isset($dr[2]) && is_int($dr[2]) ? max(0, min(254, $dr[2])) : 255) . substr(pack('V', min($filled, 0xffffff)), 0, 3);
          }
          $pool[$m][$b][] = $idx;
        }
      }
    }
    unset($pk);
  }
  // one daily puzzle as sent: where it is, its size, the game's name, its par time
  $entry = function (int $i, string $m) use ($where, $packs, $levels, $dims, $hard): array {
    $pi = $where[$i] >> 40; $li = ($where[$i] >> 20) & 0xfffff; $zi = $where[$i] & 0xfffff;
    $e = ['pack' => $packs[$pi][0], 'level' => $levels[$pi][$li], 'puzzle' => $levels[$pi]["$li/$zi"], 'w' => ord($dims[2 * $i]), 'h' => ord($dims[2 * $i + 1]), 'title' => $packs[$pi][1]];
    if ($m === 'color' && $packs[$pi][2]) $e['sure'] = true;
    $par = dailyPar($hard, $i, $e['w'] * $e['h'], $m === 'torus');
    if ($par !== null) $e['par'] = $par;
    return $e;
  };
  if ($mix) {
    // the daily (the same in every mode): per size one puzzle of every mode, from the puzzles that mode plays, no
    // picture twice that day. Colour: a picture the importer checked; a pack from an older app has none checked, then
    // up to four candidates and the app keeps the first that has one solution
    mt_srand(crc32("momogram-daily-mix-$date"));
    $seen = []; $sizes = [];
    foreach ([5, 10, 15, 0] as $b) {
      $pick = [];
      foreach ($modes as $m) {
        $list = $pool[$m][$b]; $got = null; $maybe = [];
        for ($tries = 0; $tries < 4000 && $list && !$got; $tries++) {
          $k = mt_rand(0, count($list) - 1);
          $i = $list[$k]; $list[$k] = $list[count($list) - 1]; array_pop($list);
          if (isset($seen[substr($prints, $i * 16, 16)])) continue;
          $e = $entry($i, $m);
          if ($m === 'color' && empty($e['sure'])) { if (count($maybe) < 4) $maybe[] = [$i, $e]; continue; }
          $got = [$i, $e];
        }
        foreach ($got ? [$got] : $maybe as [$i, $e]) { $seen[substr($prints, $i * 16, 16)] = true; $pick[] = ['mode' => $m] + $e; }
      }
      $sizes[] = ['size' => $b, 'puzzles' => $pick];
    }
    return ['date' => $date, 'mix' => true, 'sizes' => $sizes];
  }
  $res = [];
  foreach ($modes as $m) {
    // the same draw for a date on every call (and every server with the same packs)
    mt_srand(crc32("momogram-daily-$date" . ($m === 'normal' ? '' : "-$m")));
    $days = ['date' => $date, 'sizes' => []];
    foreach ([5, 10, 15, 0] as $b) {
      $list = $pool[$m][$b]; $seen = []; $pick = []; $sure = 0;
      // colour pictures from older packs: the app checks them and keeps five, so a few more are sent
      $want = $m === 'color' ? 15 : 5;
      for ($tries = 0; $tries < 4000 && count($pick) < $want && $list; $tries++) {
        $k = mt_rand(0, count($list) - 1);
        // (taken out by moving the last one into its place: no shifting of a list of 100 000)
        $i = $list[$k]; $list[$k] = $list[count($list) - 1]; array_pop($list);
        $fp = substr($prints, $i * 16, 16);
        if (isset($seen[$fp])) continue;
        $seen[$fp] = true;
        $pi = $where[$i] >> 40; $li = ($where[$i] >> 20) & 0xfffff; $zi = $where[$i] & 0xfffff;
        $e = ['pack' => $packs[$pi][0], 'level' => $levels[$pi][$li], 'puzzle' => $levels[$pi]["$li/$zi"], 'w' => ord($dims[2 * $i]), 'h' => ord($dims[2 * $i + 1]), 'title' => $packs[$pi][1]];
        // colour: the importer checked it (the app needn't); five of those are enough
        if ($m === 'color' && $packs[$pi][2]) { $e['sure'] = true; $sure++; }
        $par = dailyPar($hard, $i, $e['w'] * $e['h'], $m === 'torus');
        if ($par !== null) $e['par'] = $par;
        $pick[] = $e;
        if ($sure >= 5 && count($pick) >= 5) break;
      }
      // from the easiest to the hardest (puzzles of packs imported before the numbers were kept: last, as drawn)
      $order = array_keys($pick);
      usort($order, fn($x, $y) => [$pick[$x]['par'] ?? INF, $x] <=> [$pick[$y]['par'] ?? INF, $y]);
      $pick = array_map(fn($k) => $pick[$k], $order);
      $days['sizes'][] = ['size' => $b, 'puzzles' => $pick];
    }
    $res[$m] = $days;
    unset($pool[$m]);
  }
  return $res;
}

/** remove stored files no pack refers to any more */
function sweepBlobs(): void {
  global $dataDir;
  $used = [];
  foreach (q('SELECT assets FROM momo_packs WHERE assets IS NOT NULL')->fetchAll() as $r) foreach ((json_decode((string)$r['assets'], true) ?: []) as $f) $used[$f['hash'] ?? ''] = true;
  foreach (glob("$dataDir/blobs/*") ?: [] as $f) {
    $h = basename($f);
    if (substr($h, -5) === '.part') { if (filemtime($f) < time() - 86400) @unlink($f); continue; }
    // a file no pack lists yet may belong to someone's upload still in progress (pack_put comes last): kept a day
    if (!isset($used[$h]) && filemtime($f) < time() - 86400) @unlink($f);
  }
}
/** pack files no pack lists any more (a replaced version whose removal failed, an upload given up after its rename) */
function sweepPacks(): void {
  global $dataDir;
  $used = [];
  foreach (q('SELECT file FROM momo_packs')->fetchAll() as $r) $used[$r['file']] = true;
  foreach (q('SELECT id FROM momo_uploads')->fetchAll() as $r) $used[$r['id'] . '.part'] = true;
  foreach (glob("$dataDir/packs/*") ?: [] as $f) if (!isset($used[basename($f)]) && filemtime($f) < time() - 86400) @unlink($f);
}
/**
 * Who may replace a pack on the server: anyone the first time; then the one who uploaded it and the admin. A pack's
 * revision is the time it was made (io.ts newRev): one more than a day ahead of the server's clock is refused (it would
 * block every real update after it).
 */
function mayReplace($have, array $u, string $id): void {
  if ($have && (int)$have['user_id'] !== (int)$u['id'] && empty($u['admin'])) fail('owner', 403, ['by' => $have['name'] ?? null]);
}
function revOk(int $rev): void { if ($rev > (time() + 86400) * 1000) fail('future', 400); }
const HASH_RE = '/^[0-9a-f]{40}$/';

$now = gmdate('Y-m-d\TH:i:s\Z');
function q(string $sql, array $args = []): PDOStatement { global $db; $s = $db->prepare($sql); $s->execute($args); return $s; }

// ---- accounts ----
/** Cloudflare's addresses (cloudflare.com/ips): behind its proxy the player's own address comes in CF-Connecting-IP */
const CF_RANGES = ['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18',
  '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14',
  '172.64.0.0/13', '131.0.72.0/22', '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32'];
function inRange(string $ip, string $cidr): bool {
  [$net, $bits] = explode('/', $cidr);
  $a = @inet_pton($ip); $b = @inet_pton($net);
  if ($a === false || $b === false || strlen($a) !== strlen($b)) return false;
  $bits = (int)$bits; $full = intdiv($bits, 8); $rest = $bits % 8;
  if (substr($a, 0, $full) !== substr($b, 0, $full)) return false;
  if (!$rest) return true;
  $mask = (0xff << (8 - $rest)) & 0xff;
  return (ord($a[$full]) & $mask) === (ord($b[$full]) & $mask);
}
/** the player's address: Cloudflare's header only when the request really comes from Cloudflare (anyone else could send it) */
function clientIp(): string {
  $ip = (string)($_SERVER['REMOTE_ADDR'] ?? '');
  $cf = (string)($_SERVER['HTTP_CF_CONNECTING_IP'] ?? '');
  if ($cf !== '' && filter_var($cf, FILTER_VALIDATE_IP)) foreach (CF_RANGES as $r) if (inRange($ip, $r)) { $ip = $cf; break; }
  return substr($ip, 0, 64);
}
/** a hash of the right length for a password check of a name that doesn't exist (the answer takes as long) */
const DUMMY_HASH = '$2y$10$3.Fans2iPOtz79emVBKNdudfg/z.7Yh2YmMWF6Cqg9jAZGZDVaUla';

/** one writer at a time (register, and the login-failure counter) */
function withLock(string $name, callable $fn) {
  global $db, $mysql, $cfg;
  if ($mysql) {
    // MySQL locks are server-wide: named after this installation's database, so two MomoGram servers sharing a
    // database server don't wait for each other
    $name .= '_' . substr(md5((string)($cfg['dsn'] ?? '')), 0, 10);
    $lk = $db->prepare('SELECT GET_LOCK(?, 8)');
    $lk->execute([$name]);
    if ((string)$lk->fetchColumn() !== '1') fail('slow', 429);
    try { return $fn(); }
    finally { $db->prepare('SELECT RELEASE_LOCK(?)')->execute([$name]); }
  }
  // SQLite: a write lock on the whole database. PDO's commit()/rollBack() only know transactions PDO started itself,
  // so this one is ended with plain SQL too. A fail() inside exits, and SQLite rolls back when the connection closes.
  $db->exec('BEGIN IMMEDIATE');
  $ok = false;
  try {
    $r = $fn();
    $db->exec('COMMIT');
    $ok = true;
    return $r;
  } finally {
    if (!$ok) { try { $db->exec('ROLLBACK'); } catch (Throwable $e) { /* already ended */ } }
  }
}
/** one at a time per lock file (other requests aren't held up); a caller waiting longer than a minute gets "slow" */
function fileLock(string $path, callable $fn) {
  $h = @fopen($path, 'c');
  if (!$h) return $fn();
  try {
    $until = time() + 60;
    while (!flock($h, LOCK_EX | LOCK_NB)) { if (time() > $until) fail('slow', 429); usleep(200000); }
    return $fn();
  } finally { @flock($h, LOCK_UN); @fclose($h); }
}
/** a file written whole or not at all (a reader never sees half of it) */
function putAtomic(string $path, string $data): void {
  $tmp = $path . '.tmp' . getmypid();
  if (@file_put_contents($tmp, $data) === false) return;
  if (!@rename($tmp, $path)) @unlink($tmp);
}
/** failed logins are counted per address (20 in 15 minutes) and per account name (10: guessing one account's password
 *  from many addresses) */
function nameKey(string $name): string { return 'n:' . md5(mb_strtolower(trim($name))); }
function tooManyFails(string $name = ''): bool {
  return withLock('momogram_rl', function () use ($name) {
    q('DELETE FROM momo_fails WHERE at < ?', [time() - 900]);
    if ((int)q('SELECT COUNT(*) AS n FROM momo_fails WHERE ip = ?', [clientIp()])->fetch()['n'] >= 20) return true;
    return $name !== '' && (int)q('SELECT COUNT(*) AS n FROM momo_fails WHERE ip = ?', [nameKey($name)])->fetch()['n'] >= 10;
  });
}
function noteFail(string $name = ''): void {
  withLock('momogram_rl', function () use ($name) {
    q('DELETE FROM momo_fails WHERE at < ?', [time() - 900]);
    q('INSERT INTO momo_fails (ip, at) VALUES (?, ?)', [clientIp(), time()]);
    if ($name !== '') q('INSERT INTO momo_fails (ip, at) VALUES (?, ?)', [nameKey($name), time()]);
  });
}
function assetNameOk(string $n): bool {
  if ($n === '' || strlen($n) > 200) return false;
  if (preg_match('/[\x00-\x1f\\\\]/', $n)) return false;
  if ($n[0] === '/') return false;
  return !preg_match('#(^|/)\.\.(/|$)#', $n);
}
function writeCapped(string $path, string $data, int $max, bool $append): void {
  $have = $append && is_file($path) ? (int)filesize($path) : 0;
  if (strlen($data) > $max || $have + strlen($data) > $max) fail('size', 413);
  if (file_put_contents($path, $data, $append ? FILE_APPEND : 0) === false) fail('disk', 507);
}
function newToken(int $uid): string {
  global $now;
  // logins not used for a year are dropped (a lost phone's login doesn't stay valid forever)
  q('DELETE FROM momo_tokens WHERE used < ?', [gmdate('Y-m-d\TH:i:s\Z', time() - 365 * 86400)]);
  $t = bin2hex(random_bytes(32));
  q('INSERT INTO momo_tokens (hash, user_id, created, used) VALUES (?, ?, ?, ?)', [hash('sha256', $t), $uid, $now, $now]);
  return $t;
}
function user(): array {
  global $now;
  $t = $_SERVER['HTTP_X_MOMO_TOKEN'] ?? '';
  if ($t === '') fail('login', 401);
  $u = q('SELECT u.id, u.name, u.admin, u.locked, t.used FROM momo_tokens t JOIN momo_users u ON u.id = t.user_id WHERE t.hash = ?', [hash('sha256', $t)])->fetch();
  if (!$u) fail('login', 401);
  if (!empty($u['locked'])) fail('locked', 401);
  if (substr($u['used'], 0, 10) !== substr($now, 0, 10)) q('UPDATE momo_tokens SET used = ? WHERE hash = ?', [$now, hash('sha256', $t)]);
  return $u;
}
function userOut(array $u): array { return ['name' => $u['name'], 'admin' => (bool)$u['admin']]; }

$a = $_GET['a'] ?? 'info';
switch ($a) {
  case 'info':
    out(['app' => 'momogram', 'api' => API_VERSION, 'register' => ($cfg['invite'] ?? '') !== '']);

  case 'register': {
    $b = body();
    if (($cfg['invite'] ?? '') === '') fail('closed', 403);
    if (tooManyFails()) fail('slow', 429);
    if (!hash_equals((string)$cfg['invite'], (string)($b['invite'] ?? ''))) { noteFail(); fail('invite', 403); }
    $name = trim((string)($b['name'] ?? ''));
    $pass = (string)($b['password'] ?? '');
    // printable only (no control or invisible formatting characters: names are shown to everyone)
    if ($name === '' || mb_strlen($name) > 64 || !preg_match('/^[^\p{C}]+$/u', $name)) fail('name');
    // bcrypt reads 72 bytes: a longer password would be cut off without anyone knowing
    if (strlen($pass) < 6 || strlen($pass) > 72) fail('password');
    $hash = password_hash($pass, PASSWORD_DEFAULT);
    // the empty-table check and the insert stay in one lock, so two signups can't both become admin
    $u = withLock('momogram_reg', function () use ($name, $hash) {
      global $now;
      if (q('SELECT id FROM momo_users WHERE LOWER(name) = LOWER(?)', [$name])->fetch()) fail('taken', 409);
      if ((int)q('SELECT COUNT(*) AS n FROM momo_users')->fetch()['n'] >= MAX_USERS) fail('full', 403, ['max' => MAX_USERS]);
      $first = !q('SELECT id FROM momo_users LIMIT 1')->fetch();
      q('INSERT INTO momo_users (name, pass, admin, created) VALUES (?, ?, ?, ?)', [$name, $hash, $first ? 1 : 0, $now]);
      return q('SELECT * FROM momo_users WHERE name = ?', [$name])->fetch();
    });
    out(['token' => newToken((int)$u['id']), 'user' => userOut($u)]);
  }

  case 'login': {
    $b = body();
    $name = trim((string)($b['name'] ?? ''));
    if (tooManyFails($name)) fail('slow', 429);
    $u = q('SELECT * FROM momo_users WHERE LOWER(name) = LOWER(?)', [$name])->fetch();
    $pass = (string)($b['password'] ?? '');
    $ok = strlen($pass) <= 1024 && password_verify($pass, $u ? $u['pass'] : DUMMY_HASH);
    if (!$u || !$ok) { noteFail($name); fail('wrong', 403); }
    if (!empty($u['locked'])) fail('locked', 403);
    if (password_needs_rehash($u['pass'], PASSWORD_DEFAULT)) q('UPDATE momo_users SET pass = ? WHERE id = ?', [password_hash((string)$b['password'], PASSWORD_DEFAULT), $u['id']]);
    out(['token' => newToken((int)$u['id']), 'user' => userOut($u)]);
  }

  case 'logout':
    q('DELETE FROM momo_tokens WHERE hash = ?', [hash('sha256', $_SERVER['HTTP_X_MOMO_TOKEN'] ?? '')]);
    out(['ok' => true]);

  case 'me':
    out(['user' => userOut(user())]);

  case 'password': {
    $u = user(); $b = body();
    if (tooManyFails()) fail('slow', 429);
    $row = q('SELECT pass FROM momo_users WHERE id = ?', [$u['id']])->fetch();
    if (strlen((string)($b['old'] ?? '')) > 1024 || !password_verify((string)($b['old'] ?? ''), $row['pass'])) { noteFail(); fail('wrong', 403); }
    if (strlen((string)($b['password'] ?? '')) < 6 || strlen((string)($b['password'] ?? '')) > 72) fail('password');
    q('UPDATE momo_users SET pass = ? WHERE id = ?', [password_hash((string)$b['password'], PASSWORD_DEFAULT), $u['id']]);
    // every other device's login dies with the old password; this response carries a fresh one
    q('DELETE FROM momo_tokens WHERE user_id = ?', [$u['id']]);
    out(['ok' => true, 'token' => newToken((int)$u['id'])]);
  }

  // ---- admin: the accounts, and a new password for someone who forgot theirs ----
  case 'users': {
    $u = user();
    if (!$u['admin']) fail('owner', 403);
    $rows = q('SELECT u.id, u.name, u.admin, u.locked, u.created, (SELECT MAX(t.used) FROM momo_tokens t WHERE t.user_id = u.id) AS seen, (SELECT s.updated FROM momo_saves s WHERE s.user_id = u.id) AS saved FROM momo_users u ORDER BY u.id')->fetchAll();
    out(['users' => array_map(fn($r) => ['name' => $r['name'], 'admin' => (bool)$r['admin'], 'locked' => (bool)$r['locked'], 'created' => $r['created'], 'seen' => max((string)$r['seen'], (string)$r['saved']) ?: null, 'me' => (int)$r['id'] === (int)$u['id']], $rows), 'max' => MAX_USERS]);
  }
  // an admin makes an account: the only way in when config.php has no invite code
  case 'user_add': {
    $u = user(); $b = body();
    if (!$u['admin']) fail('owner', 403);
    $name = trim((string)($b['name'] ?? ''));
    $pass = (string)($b['password'] ?? '');
    if ($name === '' || mb_strlen($name) > 64) fail('name');
    if (strlen($pass) < 6 || strlen($pass) > 1024) fail('password');
    $hash = password_hash($pass, PASSWORD_DEFAULT);
    withLock('momogram_reg', function () use ($name, $hash) {
      global $now;
      if (q('SELECT id FROM momo_users WHERE LOWER(name) = LOWER(?)', [$name])->fetch()) fail('taken', 409);
      if ((int)q('SELECT COUNT(*) AS n FROM momo_users')->fetch()['n'] >= MAX_USERS) fail('full', 403, ['max' => MAX_USERS]);
      q('INSERT INTO momo_users (name, pass, admin, created) VALUES (?, ?, 0, ?)', [$name, $hash, $now]);
    });
    out(['ok' => true]);
  }
  // lock or unlock an account (not your own): a locked one is logged out everywhere and can't log in
  case 'user_lock': {
    $u = user(); $b = body();
    if (!$u['admin']) fail('owner', 403);
    $who = q('SELECT id FROM momo_users WHERE name = ?', [(string)($b['name'] ?? '')])->fetch();
    if (!$who) fail('missing', 404);
    if ((int)$who['id'] === (int)$u['id']) fail('self', 403);
    $on = !empty($b['locked']);
    q('UPDATE momo_users SET locked = ? WHERE id = ?', [$on ? 1 : 0, $who['id']]);
    if ($on) q('DELETE FROM momo_tokens WHERE user_id = ?', [$who['id']]);
    out(['ok' => true, 'locked' => $on]);
  }
  // delete an account (not your own) with its save; packs it uploaded stay for everyone
  case 'user_delete': {
    $u = user(); $b = body();
    if (!$u['admin']) fail('owner', 403);
    $who = q('SELECT id FROM momo_users WHERE name = ?', [(string)($b['name'] ?? '')])->fetch();
    if (!$who) fail('missing', 404);
    if ((int)$who['id'] === (int)$u['id']) fail('self', 403);
    q('DELETE FROM momo_tokens WHERE user_id = ?', [$who['id']]);
    q('DELETE FROM momo_saves WHERE user_id = ?', [$who['id']]);
    q('DELETE FROM momo_users WHERE id = ?', [$who['id']]);
    out(['ok' => true]);
  }
  case 'set_password': {
    $u = user(); $b = body();
    if (!$u['admin']) fail('owner', 403);
    if (strlen((string)($b['password'] ?? '')) < 6 || strlen((string)($b['password'] ?? '')) > 1024) fail('password');
    $who = q('SELECT id FROM momo_users WHERE name = ?', [(string)($b['name'] ?? '')])->fetch();
    if (!$who) fail('missing', 404);
    q('UPDATE momo_users SET pass = ? WHERE id = ?', [password_hash((string)$b['password'], PASSWORD_DEFAULT), $who['id']]);
    // logged out everywhere: the old password may be known to someone. An admin setting their own keeps this device.
    if ((int)$who['id'] === (int)$u['id']) q('DELETE FROM momo_tokens WHERE user_id = ? AND hash <> ?', [$who['id'], hash('sha256', (string)($_SERVER['HTTP_X_MOMO_TOKEN'] ?? ''))]);
    else q('DELETE FROM momo_tokens WHERE user_id = ?', [$who['id']]);
    out(['ok' => true]);
  }

  // ---- the save: one document per account, with a revision so two devices never overwrite each other ----
  case 'save': {
    $u = user();
    $row = q('SELECT rev, data, updated FROM momo_saves WHERE user_id = ?', [$u['id']])->fetch();
    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
      // the app already has this revision: no need to send the whole save again
      if ($row && isset($_GET['have']) && (int)$_GET['have'] === (int)$row['rev']) out(['rev' => (int)$row['rev'], 'updated' => $row['updated'], 'same' => true]);
      out($row ? ['rev' => (int)$row['rev'], 'updated' => $row['updated'], 'data' => json_decode($row['data'])] : ['rev' => 0, 'data' => null]);
    }
    $data = (string)file_get_contents('php://input', false, null, 0, SAVE_MAX + 1);
    // sent gzip-compressed (a save is mostly repeated keys: a fifth of the size, small enough for a keepalive upload)
    if (($_SERVER['HTTP_X_MOMO_GZIP'] ?? '') === '1') { $data = @gzdecode($data, SAVE_MAX + 1); if ($data === false) fail('json'); }
    if (strlen($data) > SAVE_MAX) fail('size', 413);
    if (!is_array(json_decode($data, true))) fail('json');
    $rev = (int)($_GET['rev'] ?? -1);
    if ($row) {
      $n = q('UPDATE momo_saves SET rev = rev + 1, data = ?, updated = ? WHERE user_id = ? AND rev = ?', [$data, $now, $u['id'], $rev])->rowCount();
      if (!$n) { $row = q('SELECT rev, data FROM momo_saves WHERE user_id = ?', [$u['id']])->fetch(); fail('changed', 409, ['rev' => (int)$row['rev'], 'data' => json_decode($row['data'])]); }
      out(['rev' => $rev + 1, 'updated' => $now]);
    }
    if ($rev !== 0) fail('changed', 409, ['rev' => 0, 'data' => null]);
    // two devices' first saves at once: the second insert hits the key and must merge like any other conflict
    try { q('INSERT INTO momo_saves (user_id, rev, data, updated) VALUES (?, 1, ?, ?)', [$u['id'], $data, $now]); }
    catch (PDOException $e) {
      if ($e->getCode() !== '23000') throw $e;
      $row = q('SELECT rev, data FROM momo_saves WHERE user_id = ?', [$u['id']])->fetch();
      fail('changed', 409, $row ? ['rev' => (int)$row['rev'], 'data' => json_decode($row['data'])] : ['rev' => 0, 'data' => null]);
    }
    out(['rev' => 1, 'updated' => $now]);
  }

  // ---- high scores, worked out from everyone's saves ----
  case 'scores': {
    user();
    // worked out again only when a save changed (or after ten minutes: "this week" moves on)
    $stamp = sha1(json_encode(q('SELECT user_id, rev FROM momo_saves ORDER BY user_id')->fetchAll()) . '|' . intdiv(time(), 600) . '|' . RATING_VERSION . '|hist');
    $cacheFile = "$dataDir/scores-cache.json";
    $cached = is_file($cacheFile) ? json_decode((string)@file_get_contents($cacheFile), true) : null;
    if (is_array($cached) && ($cached['stamp'] ?? '') === $stamp && is_array($cached['out'] ?? null)) { $o = $cached['out']; $o['best'] = (object)($o['best'] ?? []); out($o); }
    $users = []; $best = []; $week = gmdate('Y-m-d\TH:i:s\Z', time() - 7 * 86400);
    // a time counts with the rules it was played with: Platinum before Hard/Free (gold) before Normal before Easy
    $rank = ['platinum' => 0, 'hard' => 1, 'free' => 1, 'normal' => 2, 'easy' => 3];
    $empty = fn() => ['solved' => 0, 'week' => 0, 'medals' => ['bronze' => 0, 'silver' => 0, 'gold' => 0, 'platinum' => 0], 'packs' => [], 'time' => 0, 'records' => 0, 'points' => 0, 'rated' => []];
    foreach (q('SELECT u.name, s.data FROM momo_saves s JOIN momo_users u ON u.id = s.user_id')->fetchAll() as $r) {
      // one broken save (a value of the wrong type) is left out instead of failing the list for everyone
      try {
        $s = json_decode($r['data'], true);
        $mine = [];
        // every mode's puzzles (ids ending in "@mega", "@sigma", …) are counted apart: a game of its own each
        $m = []; foreach (MODES as $mk) $m[$mk] = $empty();
        foreach ((is_array($s['packs'] ?? null) ? $s['packs'] : []) as $pid => $pk) {
          // packs made in the editor don't count; old daily entries were counted on their original game (store.ts puzzleCounts)
          if (strncmp((string)$pid, 'my-', 3) === 0 || (string)$pid === 'daily' || !is_array($pk['progress'] ?? null)) continue;
          // progress of puzzles the installed pack no longer lists ("gone", MomoGram 0.52+), or the other way round
          // every puzzle the pack lists ("have", older versions); as sets, in_array per puzzle was quadratic
          $gone = isset($pk['gone']) && is_array($pk['gone']) ? array_flip(array_filter($pk['gone'], 'is_string')) : null;
          $have = $gone === null && isset($pk['have']) && is_array($pk['have']) ? array_flip(array_filter($pk['have'], 'is_string')) : null;
          foreach ($pk['progress'] as $pz => $v) {
            if (!is_array($v)) continue;
            $md = is_string($v['medal'] ?? null) ? $v['medal'] : '';
            // "have" is the puzzles the installed pack still lists. Records of the rest stay in the save and are
            // not deleted here; they just do not add to solved, points or records.
            if ($gone !== null && isset($gone[(string)$pz])) continue;
            if ($have !== null && !isset($have[preg_replace(MODE_RE, '', (string)$pz)])) continue;
            $mode = modeOf((string)$pz);
            $x = &$m[$mode];
            // PixELO counts one solve per puzzle: its first (older saves hold one per rule set, store.ts firstRated).
            // A reset puzzle keeps it, so it counts whether or not the puzzle is solved now (store.ts localStats).
            $first = null;
            if (is_array($v['rated'] ?? null)) foreach ($v['rated'] as $rr) {
              if (!is_array($rr) || !isset($rr['at'], $rr['pr'], $rr['s']) || !is_string($rr['at']) || strlen($rr['at']) > 40) continue;
              if ($first === null || strcmp($rr['at'], (string)$first['at']) < 0) $first = $rr;
            }
            if ($first !== null && count($x['rated']) < 50000) {
              $sc = (float)$first['s']; $prr = (float)$first['pr'];
              // only solves rated with the current formula (game/rating.ts RATING.version); the app redoes older ones
              if ($sc >= 0 && $sc <= 1 && $prr >= 0 && $prr <= 10000 && (int)($first['v'] ?? 0) === RATING_VERSION) $x['rated'][] = ['at' => $first['at'], 'pr' => $prr, 's' => $sc];
            }
            if (empty($v['cleared'])) { unset($x); continue; }
            $x['solved']++; $x['packs'][$pid] = ($x['packs'][$pid] ?? 0) + 1;
            if (!empty($v['at']) && $v['at'] >= $week) $x['week']++;
            if ($md !== '' && isset($x['medals'][$md])) $x['medals'][$md]++;
            // household scores stay client-reported; only absurd numbers are dropped
            $pts = is_numeric($v['pts'] ?? null) ? (int)$v['pts'] : 0;
            if ($pts < 0 || $pts > 20000) $pts = 0;
            $x['points'] += $pts;
            // the bonus for a daily puzzle solved on its day
            $bonus = is_numeric($v['bonus'] ?? null) ? (int)$v['bonus'] : 0;
            if ($bonus > 0 && $bonus <= 200) $x['points'] += $bonus;
            // the best time under the strictest rules it was played with
            $pick = null;
            $timeOk = function ($ms) { return is_numeric($ms) && ($n = (int)$ms) >= 1 && $n <= 7 * 86400 * 1000 ? $n : 0; };
            foreach ((is_array($v['times'] ?? null) ? $v['times'] : []) as $rules => $ms) {
              $n = $timeOk($ms);
              if (!$n || !isset($rank[$rules])) continue;
              if ($pick === null || [$rank[$rules], $n] < [$rank[$pick[1]], $pick[0]]) $pick = [$n, $rules];
            }
            // older progress has no times per rules: its medal tells which rules it was played with
            $byMedal = ['bronze' => 'easy', 'silver' => 'normal', 'gold' => 'free', 'platinum' => 'platinum'];
            if ($pick === null && isset($v['best'])) { $n = $timeOk($v['best']); if ($n) $pick = [$n, $byMedal[$md] ?? '']; }
            $medal = isset($x['medals'][$md]) ? $md : '';
            if ($pick) { $mine["$pid/$pz"] = [$r['name'], $pick[0], $pick[1], $medal, $pts]; $x['time'] += $pick[0]; }
            unset($x);
          }
        }
        foreach ($m as &$x) {
          // PixELO: replayed from the rated solves in order (same as game/rating.ts: start 500)
          usort($x['rated'], fn($a, $b) => strcmp((string)$a['at'], (string)$b['at']));
          $elo = 500; $peak = 500; $n = 0; $days = [];
          foreach ($x['rated'] as $rr) {
            $k = $n < 15 ? 40 : 20;
            $e = 1 / (1 + pow(10, ((float)$rr['pr'] - $elo) / 400));
            $elo = max(100, (int)round($elo + $k * ((float)$rr['s'] - $e)));
            $peak = max($peak, $elo); $n++;
            $days[substr((string)$rr['at'], 0, 10)] = $elo; // the PixELO at the end of each day played
          }
          // the PixELO over time for the player's page (ui/player.ts): one point per day, at most 300
          $hist = [];
          foreach ($days as $d => $v) $hist[] = [$d, $v];
          if (count($hist) > 300) { $step = count($hist) / 300; $keep = []; for ($i = 0; $i < 299; $i++) $keep[] = $hist[(int)floor($i * $step)]; $keep[] = end($hist); $hist = $keep; }
          $x['elo'] = $elo; $x['peak'] = $peak; $x['rated'] = $n; $x['hist'] = $hist; $x['packs'] = (object)$x['packs'];
        }
        unset($x);
        // best results of the practice games ("sprint@mega" → number)
        $pr = [];
        foreach ((is_array($s['practice'] ?? null) ? $s['practice'] : []) as $k => $v) if (is_numeric($v) && abs((float)$v) <= 10000000 && preg_match('/^[a-z]{1,12}(@[a-z]{1,8})?$/', (string)$k)) $pr[(string)$k] = 0 + $v;
        // the daily bonus account ("2026-12-09|pack/puzzle" → points, store.ts BonusLog): apart from the puzzles' points,
        // it only adds to the player's total
        $bonus = 0;
        foreach ($m as &$x) $x['bonus'] = 0;
        unset($x);
        $perDay = [];
        foreach ((is_array($s['bonus'] ?? null) ? $s['bonus'] : []) as $k => $v) if (is_numeric($v) && $v > 0 && $v <= 5000 && preg_match('/^\d{4}-\d{2}-\d{2}\|/', (string)$k)) {
          // a day has 20 daily puzzles per mode: more entries than that aren't real
          $slot = substr((string)$k, 0, 10) . modeOf(substr((string)$k, strpos((string)$k, '|') + 1));
          if (($perDay[$slot] = ($perDay[$slot] ?? 0) + 1) > 20) continue;
          $bonus += (int)$v;
          // and per mode, by the puzzle it was for (daily puzzles are normal ones)
          $m[modeOf(substr((string)$k, strpos((string)$k, '|') + 1))]['bonus'] += (int)$v;
        }
        $total = $bonus;
        foreach ($m as $x) $total += $x['points'];
        $users[] = ['name' => $r['name']] + array_diff_key($m['normal'], ['hist' => 1]) + ['modes' => $m, 'practice' => (object)$pr, 'bonus' => $bonus, 'total' => $total];
        foreach ($mine as $key => $e) $best[$key][] = $e;
      } catch (Throwable $e) { unset($x); error_log('momogram: scores skip ' . $r['name'] . ': ' . $e->getMessage()); }
    }
    $rk = fn($e) => [$rank[$e[2]] ?? 3, $e[1]];
    foreach ($best as &$l) usort($l, fn($a, $b) => $rk($a) <=> $rk($b));
    unset($l);
    // records: puzzles where someone has the best time (only counted when two or more played it)
    foreach ($best as $key => $l) if (count($l) > 1) {
      $mode = modeOf((string)$key);
      foreach ($users as &$u) if ($u['name'] === $l[0][0]) { $u['modes'][$mode]['records']++; if ($mode === 'normal') $u['records']++; }
      unset($u);
    }
    usort($users, fn($a, $b) => [$b['points'], $b['solved']] <=> [$a['points'], $a['solved']]);
    $result = ['users' => $users, 'best' => (object)$best];
    @file_put_contents($cacheFile, json_encode(['stamp' => $stamp, 'out' => $result], JSON_UNESCAPED_UNICODE), LOCK_EX);
    out($result);
  }

  // ---- packs: everyone with an account here sees every pack ----
  // the daily puzzles: 5 per size (5×5, 10×10, 15×15, bigger), the same for everyone on a date, drawn from the
  // packs on this server (not the ones made in the editor); worked out once per date and kept
  case 'daily': {
    user();
    $date = (string)($_GET['date'] ?? '');
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $dm) || !checkdate((int)$dm[2], (int)$dm[3], (int)$dm[1])) fail('date');
    // no later than tomorrow (time zones), no earlier than the first daily of the server
    if ($date > gmdate('Y-m-d', time() + 86400) || $date < '2024-01-01') fail('date');
    // each mode has daily puzzles of its own (the normal ones stay what they were): Mega from every puzzle, Torus
    // from the puzzles checked for it (their mark in the pack), Colour from the colour pictures; whether a colour
    // picture has one solution is worked out by the app, so Colour sends more and the app keeps the first five
    // all=1: every mode's draw in one answer (one file per date, fetched by the app at its start). mode=…: one mode
    // (older versions of the app)
    $all = !empty($_GET['all']);
    // mix=1: the daily of MomoGram 0.67.1 and later, the same in every mode: per size one puzzle of every mode
    if (!empty($_GET['mix'])) {
      if (!is_dir("$dataDir/daily")) @mkdir("$dataDir/daily", 0770, true);
      $f = "$dataDir/daily/$date-mix.json";
      if (is_file($f)) { header('Content-Type: application/json'); readfile($f); exit; }
      out(fileLock("$dataDir/daily/.lock", function () use ($dataDir, $date, $f) {
        if (is_file($f)) return json_decode((string)file_get_contents($f), true);
        $o = dailyDraw($dataDir, $date, MODES, true);
        // a date in the past or today is fixed; tomorrow's may still change with new packs
        if ($date <= gmdate('Y-m-d')) putAtomic($f, json_encode($o, JSON_UNESCAPED_UNICODE));
        return $o;
      }));
    }
    $mode = in_array($_GET['mode'] ?? '', MODES, true) ? (string)$_GET['mode'] : 'normal';
    if (!is_dir("$dataDir/daily")) @mkdir("$dataDir/daily", 0770, true);
    $fileOf = fn(string $m) => "$dataDir/daily/$date" . ($m === 'normal' ? '' : "-$m") . '.json';
    $cache = $all ? "$dataDir/daily/$date-all.json" : $fileOf($mode);
    // a day's file from before a mode was added is made again (the modes it has stay as they were)
    $complete = function (string $f) use ($all) { if (!is_file($f)) return false; if (!$all) return true; $d = json_decode((string)file_get_contents($f), true); return is_array($d['modes'] ?? null) && !array_diff(MODES, array_keys($d['modes'])); };
    if ($complete($cache)) { header('Content-Type: application/json'); readfile($cache); exit; }
    // (a lock file, not the database: the draw reads every pack for seconds, and a database lock held that long made
    // every other request of the morning wait and fail)
    $out = fileLock("$dataDir/daily/.lock", function () use ($dataDir, $date, $cache, $mode, $all, $fileOf, $complete) {
      if ($complete($cache)) return json_decode((string)file_get_contents($cache), true);
      $modes = $all ? MODES : [$mode];
      $res = [];
      // a mode's draw made before (by an older app) stays what it was
      $todo = [];
      foreach ($modes as $m) { $f = $fileOf($m); if (is_file($f) && ($d = json_decode((string)file_get_contents($f), true))) $res[$m] = $d; else $todo[] = $m; }
      if ($todo) foreach (dailyDraw($dataDir, $date, $todo) as $m => $d) {
        $res[$m] = $d;
        if ($date <= gmdate('Y-m-d')) putAtomic($fileOf($m), json_encode($d, JSON_UNESCAPED_UNICODE));
      }
      $o = $all ? ['date' => $date, 'modes' => $res] : $res[$mode];
      // a date in the past or today is fixed; tomorrow's may still change with new packs
      if ($all && $date <= gmdate('Y-m-d')) putAtomic($cache, json_encode($o, JSON_UNESCAPED_UNICODE));
      return $o;
    });
    out($out);
  }

  case 'packs': {
    user();
    $list = [];
    foreach (q('SELECT p.pack_id, p.meta, p.size, p.updated, p.assets, u.name FROM momo_packs p LEFT JOIN momo_users u ON u.id = p.user_id ORDER BY p.updated DESC')->fetchAll() as $r) {
      $e = ['id' => $r['pack_id'], 'size' => (int)$r['size'], 'updated' => $r['updated'], 'by' => $r['name'], 'meta' => json_decode($r['meta'])];
      // split packs: how much of it is music (it can be left out when downloading)
      if ($r['assets'] !== null) { $m = 0; foreach ((json_decode((string)$r['assets'], true) ?: []) as $f) if (!empty($f['music'])) $m += (int)($f['size'] ?? 0); $e['music'] = $m; $e['split'] = true; }
      $list[] = $e;
    }
    out(['packs' => $list]);
  }

  case 'pack': {
    user();
    $r = q('SELECT file, size, assets FROM momo_packs WHERE pack_id = ?', [(string)($_GET['id'] ?? '')])->fetch();
    $f = $r ? "$dataDir/packs/{$r['file']}" : '';
    if (!$r || !is_file($f)) fail('missing', 404);
    // a split pack's file is its pack.json, not a zip: fetched with pack_split
    if ($r['assets'] !== null) fail('split', 409);
    header('Content-Type: application/zip');
    header('Content-Length: ' . filesize($f));
    while (ob_get_level()) ob_end_clean();
    readfile($f);
    exit;
  }

  // upload: begin (metadata) → part 0..n-1 (raw bytes) → end
  case 'upload_begin': {
    $u = user(); $b = body();
    $id = (string)($b['id'] ?? '');
    if ($id === '' || strlen($id) > 190) fail('id');
    // uploads given up more than a day ago: their entry and their half-written file
    foreach (q('SELECT id FROM momo_uploads WHERE created < ?', [gmdate('Y-m-d\TH:i:s\Z', time() - 86400)])->fetchAll() as $old) @unlink("$dataDir/packs/{$old['id']}.part");
    q('DELETE FROM momo_uploads WHERE created < ?', [gmdate('Y-m-d\TH:i:s\Z', time() - 86400)]);
    // the server keeps only the newest version of a pack: an older or the same one isn't sent at all
    $rev = (int)($b['meta']['rev'] ?? 1);
    $have = q('SELECT p.meta, p.user_id, u.name FROM momo_packs p LEFT JOIN momo_users u ON u.id = p.user_id WHERE p.pack_id = ?', [$id])->fetch();
    revOk($rev);
    mayReplace($have, $u, $id);
    if ($have && (int)(json_decode($have['meta'], true)['rev'] ?? 1) >= $rev) fail('have', 409, ['rev' => (int)(json_decode($have['meta'], true)['rev'] ?? 1)]);
    if ((int)q('SELECT COUNT(*) AS n FROM momo_uploads WHERE user_id = ?', [$u['id']])->fetch()['n'] >= 4) fail('busy', 429);
    $metaJson = json_encode($b['meta'] ?? new stdClass, JSON_UNESCAPED_UNICODE);
    if ($metaJson === false || strlen($metaJson) > META_MAX) fail('size', 413);
    $up = bin2hex(random_bytes(16));
    q('INSERT INTO momo_uploads (id, pack_id, meta, user_id, parts, created) VALUES (?, ?, ?, ?, 0, ?)', [$up, $id, $metaJson, $u['id'], $now]);
    // parts must fit the host's post_max_size
    $pm = ini_get('post_max_size'); $n = (int)$pm; $unit = strtolower(substr(trim((string)$pm), -1));
    $lim = $n * ($unit === 'g' ? 1 << 30 : ($unit === 'm' ? 1 << 20 : ($unit === 'k' ? 1 << 10 : 1)));
    $size = $lim > 0 ? min(PART_MAX / 2, (int)($lim * 0.8)) : PART_MAX / 2;
    out(['upload' => $up, 'part' => max(65536, $size)]);
  }

  case 'upload_part': {
    $u = user();
    $up = q('SELECT * FROM momo_uploads WHERE id = ? AND user_id = ?', [(string)($_GET['upload'] ?? ''), $u['id']])->fetch();
    if (!$up) fail('upload', 404);
    $i = (int)($_GET['i'] ?? -1);
    $data = (string)file_get_contents('php://input', false, null, 0, PART_MAX + 1);
    if (strlen($data) > PART_MAX) fail('part', 413);
    // one part at a time per upload (a part sent twice at once, after a timeout, must not be written twice)
    fileLock("$dataDir/packs/{$up['id']}.lock", function () use ($up, $i, $data, $dataDir) {
      $parts = (int)q('SELECT parts FROM momo_uploads WHERE id = ?', [$up['id']])->fetch()['parts'];
      if ($i !== $parts) fail('order', 409, ['next' => $parts]);
      writeCapped("$dataDir/packs/{$up['id']}.part", $data, PACK_MAX, $i !== 0);
      q('UPDATE momo_uploads SET parts = parts + 1 WHERE id = ?', [$up['id']]);
    });
    @unlink("$dataDir/packs/{$up['id']}.lock");
    out(['next' => $i + 1]);
  }

  case 'upload_end': {
    $u = user();
    $up = q('SELECT * FROM momo_uploads WHERE id = ? AND user_id = ?', [(string)($_GET['upload'] ?? ''), $u['id']])->fetch();
    $part = $up ? "$dataDir/packs/{$up['id']}.part" : '';
    if (!$up || !is_file($part)) fail('upload', 404);
    $fh = fopen($part, 'rb'); $magic = fread($fh, 2); fclose($fh);
    if ($magic !== 'PK') { unlink($part); fail('zip'); }
    $meta = json_decode($up['meta'], true);
    $have = q('SELECT meta, user_id FROM momo_packs WHERE pack_id = ?', [$up['pack_id']])->fetch();
    if ($have && (int)$have['user_id'] !== (int)$u['id'] && empty($u['admin'])) { unlink($part); q('DELETE FROM momo_uploads WHERE id = ?', [$up['id']]); fail('owner', 403); }
    if ($have && (int)(json_decode($have['meta'], true)['rev'] ?? 1) >= (int)($meta['rev'] ?? 1)) {
      unlink($part); q('DELETE FROM momo_uploads WHERE id = ?', [$up['id']]); fail('have', 409);
    }
    $file = $up['id'] . '.zip';
    rename($part, "$dataDir/packs/$file");
    $old = q('SELECT file FROM momo_packs WHERE pack_id = ?', [$up['pack_id']])->fetch();
    $db->beginTransaction();
    q('DELETE FROM momo_packs WHERE pack_id = ?', [$up['pack_id']]);
    // (it stays the uploader's pack when the admin brings a new version)
    q('INSERT INTO momo_packs (pack_id, file, meta, size, user_id, updated, assets) VALUES (?, ?, ?, ?, ?, ?, NULL)', [$up['pack_id'], $file, $up['meta'], filesize("$dataDir/packs/$file"), $have ? (int)$have['user_id'] : $u['id'], $now]);
    q('DELETE FROM momo_uploads WHERE id = ?', [$up['id']]);
    $db->commit();
    if ($old && $old['file'] !== $file) @unlink("$dataDir/packs/{$old['file']}");
    sweepPacks();
    out(['ok' => true]);
  }

  // ---- split packs: pack.json and its files by hash; a file the server has already is not sent again ----
  case 'pack_split': {
    user();
    $r = q('SELECT file, assets FROM momo_packs WHERE pack_id = ?', [(string)($_GET['id'] ?? '')])->fetch();
    if (!$r) fail('missing', 404);
    if ($r['assets'] === null) out(['kind' => 'zip']);
    $f = "$dataDir/packs/{$r['file']}";
    if (!is_file($f)) fail('missing', 404);
    $assets = json_decode((string)$r['assets'], true);
    if (!is_array($assets)) fail('broken', 500);
    // the pack.json goes out as stored (checked when it was put): not read into memory and encoded again (a big
    // game's is tens of MB)
    $fh = fopen($f, 'rb');
    $head = (string)fread($fh, 1);
    if ($head !== '{') { fclose($fh); fail('broken', 500); }
    header('Content-Type: application/json; charset=utf-8');
    while (ob_get_level()) ob_end_clean();
    echo '{"kind":"split","now":"' . gmdate('Y-m-d\TH:i:s\Z') . '","assets":' . json_encode($assets, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ',"pack":{';
    fpassthru($fh);
    fclose($fh);
    echo '}';
    exit;
  }

  case 'blobs_missing': {
    user(); $b = body();
    $miss = [];
    $hashes = (array)($b['hashes'] ?? []);
    if (count($hashes) > ASSETS_MAX) fail('size', 413);
    foreach ($hashes as $h) {
      if (!is_string($h) || !preg_match(HASH_RE, $h)) continue;
      // one the client won't send again counts as new, so sweepBlobs keeps it until its pack_put
      if (is_file("$dataDir/blobs/$h")) @touch("$dataDir/blobs/$h"); else $miss[] = $h;
    }
    out(['missing' => $miss]);
  }

  // one file in parts: ?hash=&i=&n= (raw bytes); the last part checks the hash
  case 'blob_part': {
    $u = user();
    $h = (string)($_GET['hash'] ?? ''); $i = (int)($_GET['i'] ?? -1); $n = (int)($_GET['n'] ?? 0);
    if (!preg_match(HASH_RE, $h) || $i < 0 || $n < 1 || $i >= $n || $n > ASSETS_MAX) fail('args');
    // one half-written file per account: two people sending the same file at once don't write into each other's
    $part = "$dataDir/blobs/$h.{$u['id']}.part";
    // an existing blob whose bytes no longer match its name must be replaced, not trusted
    if (is_file("$dataDir/blobs/$h")) {
      if (sha1_file("$dataDir/blobs/$h") === $h) { @touch("$dataDir/blobs/$h"); @unlink($part); out(['ok' => true]); }
      @unlink("$dataDir/blobs/$h");
    }
    $data = (string)file_get_contents('php://input');
    if (strlen($data) > PART_MAX) fail('part', 413);
    if ($i > 0 && !is_file($part)) fail('order', 409, ['next' => 0]);
    if (!is_file($part)) {
      // uploads given up (nothing written for an hour) don't keep a slot
      $open = 0;
      foreach (glob("$dataDir/blobs/*.part") ?: [] as $f) { if (filemtime($f) < time() - 3600) @unlink($f); else $open++; }
      if ($open >= 8) fail('busy', 429);
    }
    writeCapped($part, $data, BLOB_MAX, $i !== 0);
    if ($i === $n - 1) {
      if (sha1_file($part) !== $h) { unlink($part); fail('hash'); }
      rename($part, "$dataDir/blobs/$h");
    }
    out(['ok' => true]);
  }

  case 'blob': {
    user();
    $h = (string)($_GET['hash'] ?? '');
    if (!preg_match(HASH_RE, $h) || !is_file("$dataDir/blobs/$h")) fail('missing', 404);
    $path = "$dataDir/blobs/$h";
    // proxies must not gzip this: the client checks SHA-1 of the raw bytes
    header('Content-Type: application/octet-stream');
    header('Content-Encoding: identity');
    header('Cache-Control: no-store');
    @ini_set('zlib.output_compression', '0');
    header('Content-Length: ' . filesize($path));
    while (ob_get_level()) ob_end_clean();
    readfile($path);
    exit;
  }

  // before an upload: may this version go up? (the files aren't sent for nothing)
  case 'upload_check': {
    $u = user();
    $id = (string)($_GET['id'] ?? ''); $rev = (int)($_GET['rev'] ?? 1);
    if ($id === '' || strlen($id) > 190) fail('id');
    revOk($rev);
    $have = q('SELECT p.meta, p.user_id, u.name FROM momo_packs p LEFT JOIN momo_users u ON u.id = p.user_id WHERE p.pack_id = ?', [$id])->fetch();
    mayReplace($have, $u, $id);
    if ($have && (int)(json_decode($have['meta'], true)['rev'] ?? 1) >= $rev) fail('have', 409, ['rev' => (int)(json_decode($have['meta'], true)['rev'] ?? 1)]);
    out(['ok' => true]);
  }

  // a split pack: its pack.json and file list; every file must be on the server already
  case 'pack_put': {
    $u = user(); $b = body();
    $id = (string)($b['id'] ?? '');
    if ($id === '' || strlen($id) > 190 || !is_array($b['pack'] ?? null)) fail('id');
    $meta = (array)($b['meta'] ?? []);
    $rev = (int)($meta['rev'] ?? 1);
    $have = q('SELECT p.meta, p.user_id, p.file, u.name FROM momo_packs p LEFT JOIN momo_users u ON u.id = p.user_id WHERE p.pack_id = ?', [$id])->fetch();
    revOk($rev);
    mayReplace($have, $u, $id);
    if ($have && (int)(json_decode($have['meta'], true)['rev'] ?? 1) >= $rev) fail('have', 409, ['rev' => (int)(json_decode($have['meta'], true)['rev'] ?? 1)]);
    $list = (array)($b['assets'] ?? []);
    if (count($list) > ASSETS_MAX) fail('size', 413);
    $metaJson = json_encode($meta, JSON_UNESCAPED_UNICODE);
    if ($metaJson === false || strlen($metaJson) > META_MAX) fail('size', 413);
    $assets = []; $size = 0;
    foreach ($list as $f) {
      $h = (string)($f['hash'] ?? '');
      $name = (string)($f['name'] ?? '');
      if (!assetNameOk($name)) fail('name');
      if (!preg_match(HASH_RE, $h) || !is_file("$dataDir/blobs/$h")) fail('blob', 409, ['hash' => $h]);
      if (sha1_file("$dataDir/blobs/$h") !== $h) fail('hash', 409, ['hash' => $h]);
      $sz = (int)filesize("$dataDir/blobs/$h");
      if ($sz > BLOB_MAX || $size + $sz > PACK_MAX) fail('size', 413);
      $assets[] = ['name' => $name, 'hash' => $h, 'size' => $sz, 'music' => !empty($f['music'])];
      $size += $sz;
    }
    $json = json_encode($b['pack'], JSON_UNESCAPED_UNICODE);
    if ($json === false || strlen($json) > JSON_MAX || $size + strlen($json) > PACK_MAX) fail('size', 413);
    $file = bin2hex(random_bytes(16)) . '.json';
    if (file_put_contents("$dataDir/packs/$file", $json) === false) fail('disk', 507);
    $size += strlen($json);
    $db->beginTransaction();
    q('DELETE FROM momo_packs WHERE pack_id = ?', [$id]);
    q('INSERT INTO momo_packs (pack_id, file, meta, size, user_id, updated, assets) VALUES (?, ?, ?, ?, ?, ?, ?)', [$id, $file, $metaJson, $size, $have ? (int)$have['user_id'] : $u['id'], $now, json_encode($assets)]);
    $db->commit();
    if ($have && $have['file'] !== $file) @unlink("$dataDir/packs/{$have['file']}");
    sweepBlobs();
    sweepPacks();
    out(['ok' => true]);
  }

  case 'pack_delete': {
    $u = user();
    $r = q('SELECT file, user_id FROM momo_packs WHERE pack_id = ?', [(string)($_GET['id'] ?? '')])->fetch();
    if (!$r) fail('missing', 404);
    if ((int)$r['user_id'] !== (int)$u['id'] && !$u['admin']) fail('owner', 403);
    q('DELETE FROM momo_packs WHERE pack_id = ?', [(string)$_GET['id']]);
    @unlink("$dataDir/packs/{$r['file']}");
    sweepBlobs();
    out(['ok' => true]);
  }
}
fail('unknown', 404);
