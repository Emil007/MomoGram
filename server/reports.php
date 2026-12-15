<?php
// MomoGram server, optional: debug reports (the 🐞 button in the app's pause menu and options). A report holds what
// the app knows about a problem (device, settings, the puzzle and its board, the last moves and errors) with a
// screenshot and the player's words. They go to their own files in the data folder (reports/<id>.json.gz), not into
// the database. Only for players logged in here; only admins list, download and delete them. Delete this file to
// switch the feature off.
//   POST ?a=add      one report (JSON)                 GET ?a=list          the reports (admins)
//   GET ?a=get&id=…  one report, as JSON (admins)      POST ?a=delete&id=…  (admins)
declare(strict_types=1);

const REPORT_MAX = 12 * 1024 * 1024; // with a screenshot
const REPORTS_KEPT = 200;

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
    error_log('momogram reports: ' . $e['message'] . ' in ' . $e['file'] . ':' . $e['line']);
    if (!headers_sent()) { http_response_code(500); header('Content-Type: application/json; charset=utf-8'); echo '{"error":"server"}'; }
  }
});
set_exception_handler(function (Throwable $e) { error_log('momogram reports: ' . $e); fail('server', 500); });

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
if (!empty($user['locked'])) fail('locked', 401);

$dir = "$dataDir/reports";
if (!is_dir($dir) && !@mkdir($dir, 0770, true)) fail('setup', 500);
$admin = function () use ($user) { if (empty($user['admin'])) fail('admin', 403); };
$idOk = fn(string $id) => (bool)preg_match('/^\d{8}-\d{6}-[0-9a-f]{8}$/', $id);
$read = function (string $id) use ($dir): ?array { $d = @gzdecode((string)@file_get_contents("$dir/$id.json.gz")); $j = $d ? json_decode($d, true) : null; return is_array($j) ? $j : null; };

switch ((string)($_GET['a'] ?? '')) {
  case 'add': {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    $raw = (string)file_get_contents('php://input', false, null, 0, REPORT_MAX + 1);
    if (strlen($raw) > REPORT_MAX) fail('size', 413);
    $j = json_decode($raw, true);
    if (!is_array($j)) fail('json');
    $id = gmdate('Ymd-His') . '-' . bin2hex(random_bytes(4));
    // who sent it, from the login (not what the report says)
    $j['by'] = $user['name'];
    $j['received'] = gmdate('Y-m-d\TH:i:s\Z');
    if (file_put_contents("$dir/$id.json.gz", gzencode(json_encode($j, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), 6)) === false) fail('disk', 507);
    // the oldest go when there are too many
    $all = glob("$dir/*.json.gz") ?: []; sort($all);
    foreach (array_slice($all, 0, max(0, count($all) - REPORTS_KEPT)) as $f) @unlink($f);
    out(['ok' => true, 'id' => $id]);
  }
  case 'list': {
    $admin();
    $all = glob("$dir/*.json.gz") ?: []; rsort($all);
    $list = [];
    foreach ($all as $f) {
      $id = basename($f, '.json.gz');
      $j = $read($id);
      $list[] = ['id' => $id, 'at' => (string)($j['received'] ?? ''), 'by' => $j['by'] ?? null, 'version' => (string)($j['version'] ?? ''),
        'text' => mb_substr((string)($j['text'] ?? ''), 0, 300), 'size' => filesize($f)];
    }
    out(['reports' => $list]);
  }
  case 'get': {
    $admin();
    $id = (string)($_GET['id'] ?? '');
    if (!$idOk($id) || !is_file("$dir/$id.json.gz")) fail('missing', 404);
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="momogram-report-' . $id . '.json"');
    echo gzdecode((string)file_get_contents("$dir/$id.json.gz"));
    exit;
  }
  case 'delete': {
    $admin();
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') fail('method', 405);
    $id = (string)($_GET['id'] ?? '');
    if (!$idOk($id)) fail('missing', 404);
    @unlink("$dir/$id.json.gz");
    out(['ok' => true]);
  }
}
fail('unknown', 404);
