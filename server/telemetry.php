<?php
// MomoGram server, optional: play recordings (app Options → "Help with the difficulty", off by default). After a
// solved puzzle the app sends every move with its time and the puzzle's solution. They go to their own files in
// the data folder (telemetry/YYYY-MM.ndjson.gz, one gzip member per recording), not into the database, so they
// never slow down syncing. Only for players logged in here. Used offline (tools/) to fit the par times to how
// people really play. Delete this file to switch the feature off for everyone.
//   POST ?a=add     one recording (JSON)           GET ?a=count   how many of yours are kept
//   GET ?a=export   all recordings, gzip (admins only)
//   POST ?a=pause   {on: true|false}: stop / start taking recordings (admins only; the players' option stays as it is)
declare(strict_types=1);

const REC_MAX = 2 * 1024 * 1024; // one recording: a 50×50 with every move is far below this

header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Momo-Token');
header('Access-Control-Max-Age: 86400');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') exit;

function out(array $data, int $code = 200): void {
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}
function fail(string $error, int $code = 400): void { out(['error' => $error], $code); }
// warnings and notices never go into the answer (they'd break the JSON); a fatal error (memory, time) still answers
ini_set('display_errors', '0');
register_shutdown_function(function () {
  $e = error_get_last();
  if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR], true)) {
    error_log('momogram telemetry: ' . $e['message'] . ' in ' . $e['file'] . ':' . $e['line']);
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); echo '{"error":"server"}'; }
  }
});
set_exception_handler(function (Throwable $e) { error_log('momogram telemetry: ' . $e); fail('server', 500); });

// the same data folder and database as api.php (only read here: who is logged in)
$cfg = require __DIR__ . '/config.php';
$base = rtrim(str_replace('\\', '/', (string)($cfg['data_dir'] ?? (is_file(__DIR__ . '/data/key.php') ? __DIR__ . '/data' : dirname(__DIR__, 2) . '/momogram-data'))), '/');
if (!is_file("$base/key.php")) fail('setup', 500); // api.php sets the folder up on its first call
$dataDir = $base . '/' . (require "$base/key.php");
$dsn = ($cfg['dsn'] ?? '') !== '' ? $cfg['dsn'] : "sqlite:$dataDir/momogram.sqlite";
$db = new PDO($dsn, $cfg['user'] ?? '', $cfg['password'] ?? '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
if ($db->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'mysql') $db->exec('PRAGMA busy_timeout = 5000');

$tok = (string)($_SERVER['HTTP_X_MOMO_TOKEN'] ?? '');
if ($tok === '') fail('login', 401);
$st = $db->prepare('SELECT u.* FROM momo_tokens t JOIN momo_users u ON u.id = t.user_id WHERE t.hash = ?');
$st->execute([hash('sha256', $tok)]);
$user = $st->fetch();
if (!$user) fail('login', 401);
if (!empty($user['locked'])) fail('locked', 401); // locked by an admin (api.php)

$dir = "$dataDir/telemetry";
if (!is_dir($dir) && !@mkdir($dir, 0770, true)) fail('setup', 500);
/** every recording file, oldest first */
$files = function () use ($dir): array { $f = glob("$dir/*.ndjson.gz") ?: []; sort($f); return $f; };

$lock = fopen("$dir/.lock", 'c');
/** recordings are kept 24 months: older monthly files go (with their counts) */
const KEEP_MONTHS = 24;
/** how many recordings each player has per monthly file, kept in counts.json so `count` never reads them all.
 *  Made again from the files (read line by line, not whole) when it's missing. Call with the lock held. */
$counts = function () use ($dir, $files): array {
  $c = is_file("$dir/counts.json") ? json_decode((string)@file_get_contents("$dir/counts.json"), true) : null;
  if (is_array($c)) return $c;
  $c = [];
  foreach ($files() as $f) {
    $month = basename($f, '.ndjson.gz'); $c[$month] = [];
    $h = @gzopen($f, 'rb');
    if (!$h) continue;
    while (($l = gzgets($h, 64 * 1024)) !== false) {
      if (!preg_match('/^\{"user":("(?:[^"\\\\]|\\\\.)*"),/', $l, $m)) continue;
      $who = (string)json_decode($m[1]);
      $c[$month][$who] = ($c[$month][$who] ?? 0) + 1;
    }
    gzclose($h);
  }
  file_put_contents("$dir/counts.json", json_encode($c, JSON_UNESCAPED_UNICODE));
  return $c;
};
$prune = function (array $c) use ($dir, $files): array {
  $oldest = gmdate('Y-m', strtotime(gmdate('Y-m-01') . ' -' . (KEEP_MONTHS - 1) . ' months'));
  foreach ($files() as $f) { $month = basename($f, '.ndjson.gz'); if ($month < $oldest) { @unlink($f); unset($c[$month]); } }
  return $c;
};
// an admin can stop taking recordings: they are answered and dropped (nothing kept, nothing queued on the devices)
$paused = is_file("$dir/.paused");

switch ((string)($_GET['a'] ?? '')) {
  case 'add': {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    if ($paused) out(['ok' => true, 'paused' => true]);
    $raw = (string)file_get_contents('php://input', false, null, 0, REC_MAX + 1);
    if (strlen($raw) > REC_MAX) fail('size', 413);
    $rec = json_decode($raw, true);
    if (!is_array($rec) || !isset($rec['rows'], $rec['ev']) || !is_array($rec['rows']) || !is_array($rec['ev'])) fail('json');
    // who and when come from the server, not the app
    $rec = ['user' => (string)$user['name'], 'got' => gmdate('Y-m-d\TH:i:s\Z')] + $rec;
    $line = json_encode($rec, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
    flock($lock, LOCK_EX);
    $month = gmdate('Y-m');
    $c = $prune($counts()); // (before this one is written: a rebuilt count would hold it already)
    $ok = file_put_contents("$dir/$month.ndjson.gz", gzencode($line, 6), FILE_APPEND);
    if ($ok !== false) {
      $c[$month][(string)$user['name']] = ($c[$month][(string)$user['name']] ?? 0) + 1;
      file_put_contents("$dir/counts.json", json_encode($c, JSON_UNESCAPED_UNICODE));
    }
    flock($lock, LOCK_UN);
    if ($ok === false) fail('write', 500);
    out(['ok' => true]);
  }
  case 'count': {
    // yours; for an admin also all of them, per player
    $n = 0; $per = [];
    flock($lock, LOCK_EX);
    $c = $counts();
    flock($lock, LOCK_UN);
    foreach ($c as $month => $whos) foreach ($whos as $who => $k) {
      if ((string)$who === (string)$user['name']) $n += $k;
      $per[(string)$who] = ($per[(string)$who] ?? 0) + $k;
    }
    $res = ['n' => $n, 'paused' => $paused];
    if (!empty($user['admin'])) { arsort($per); $res += ['total' => array_sum($per), 'users' => count($per), 'per' => (object)$per]; }
    out($res);
  }
  case 'pause': {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    if (empty($user['admin'])) fail('admin', 403);
    $b = json_decode((string)file_get_contents('php://input'), true);
    if (!empty($b['on'])) { if (!@touch("$dir/.paused")) fail('write', 500); } else @unlink("$dir/.paused");
    out(['paused' => is_file("$dir/.paused")]);
  }
  case 'export': {
    if (empty($user['admin'])) fail('admin', 403);
    header('Content-Type: application/gzip');
    header('Content-Disposition: attachment; filename="momogram-recordings-' . gmdate('Y-m-d') . '.ndjson.gz"');
    foreach ($files() as $f) readfile($f);
    exit;
  }
}
fail('action');
