<?php
// MomoGram server, optional: play recordings (app Options → "Help with the difficulty", off by default). After a
// solved puzzle the app sends every move with its time and the puzzle's solution. They go to their own files in
// the data folder (telemetry/YYYY-MM.ndjson.gz, one gzip member per recording), not into the database, so they
// never slow down syncing. Only for players logged in here. Used offline (tools/) to fit the par times to how
// people really play. Delete this file to switch the feature off for everyone.
//   POST ?a=add     one recording (JSON)           GET ?a=count   how many of yours are kept
//   POST ?a=delete  delete all of yours            GET ?a=export  all recordings, gzip (admins only)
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
/** the lines of one file (gzip members one after another read as one stream) */
$lines = function (string $f): array { $l = @gzfile($f); return $l ? array_values(array_filter(array_map(fn($x) => rtrim($x, "\n"), $l), fn($x) => $x !== '')) : []; };
$lock = fopen("$dir/.lock", 'c');
// an admin can stop taking recordings: they are answered and dropped (nothing kept, nothing queued on the devices)
$paused = is_file("$dir/.paused");

switch ((string)($_GET['a'] ?? '')) {
  case 'add': {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    if ($paused) out(['ok' => true, 'paused' => true]);
    $raw = (string)file_get_contents('php://input');
    if (strlen($raw) > REC_MAX) fail('size', 413);
    $rec = json_decode($raw, true);
    if (!is_array($rec) || !isset($rec['rows'], $rec['ev']) || !is_array($rec['rows']) || !is_array($rec['ev'])) fail('json');
    // who and when come from the server, not the app
    $rec = ['user' => (string)$user['name'], 'got' => gmdate('Y-m-d\TH:i:s\Z')] + $rec;
    $line = json_encode($rec, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
    flock($lock, LOCK_EX);
    $ok = file_put_contents("$dir/" . gmdate('Y-m') . '.ndjson.gz', gzencode($line, 6), FILE_APPEND);
    flock($lock, LOCK_UN);
    if ($ok === false) fail('write', 500);
    out(['ok' => true]);
  }
  case 'count': {
    $n = 0;
    $needle = '"user":' . json_encode((string)$user['name'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ',';
    foreach ($files() as $f) foreach ($lines($f) as $l) if (strncmp($l, '{' . $needle, strlen($needle) + 1) === 0) $n++;
    out(['n' => $n, 'paused' => $paused]);
  }
  case 'delete': {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    $needle = '{"user":' . json_encode((string)$user['name'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . ',';
    $gone = 0;
    flock($lock, LOCK_EX);
    foreach ($files() as $f) {
      $keep = [];
      foreach ($lines($f) as $l) { if (strncmp($l, $needle, strlen($needle)) === 0) $gone++; elseif ($l !== '') $keep[] = $l; }
      if (!$keep) @unlink($f); else file_put_contents("$f.tmp", gzencode(implode("\n", $keep) . "\n", 6)) && rename("$f.tmp", $f);
    }
    flock($lock, LOCK_UN);
    out(['deleted' => $gone]);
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
