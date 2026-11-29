<?php
// MomoGram server settings. Edit this file, then upload the whole "server" folder to your web space.
return [
  // Database. MySQL / MariaDB (what Plesk offers):
  //   'dsn' => 'mysql:host=localhost;dbname=momogram;charset=utf8mb4', 'user' => 'momogram', 'password' => '...',
  // or leave it empty for SQLite (no database needed: a file in the data folder):
  'dsn' => '',
  'user' => '',
  'password' => '',

  // Required to create an account: give it only to the people who should use this server.
  // Accounts can't be created while this is empty.
  'invite' => '',

  // Uploaded packs and the SQLite file. This must not be reachable from the web.
  // Default is next to the web root when this folder is published as httpdocs/<name>/ (Plesk: beside httpdocs).
  // `server/data` sits inside the web tree: Apache's .htaccess hides it, nginx does not.
  // A server set up before 0.48 keeps its data in server/data: while that folder exists, it stays in use.
  'data_dir' => is_dir(__DIR__ . '/data') ? __DIR__ . '/data' : dirname(__DIR__, 2) . '/momogram-data',
];
