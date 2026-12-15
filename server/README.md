# MomoGram server

A small server for your household. It does three things:

- It keeps each player's progress, paused puzzle, settings and library order the same on every device.
- It keeps puzzle packs that everyone with an account can download.
- It shows high scores: puzzles solved, medals, points, PixELO and the fastest times for every puzzle.

It's a single PHP file. You need PHP 7.4 or newer with PDO and mbstring, and either a MySQL/MariaDB database
(any Plesk hosting has one) or nothing at all: without a database it uses SQLite (`pdo_sqlite`).

## Setup on Plesk

1. **Create the database** (or skip this for SQLite). In Plesk, go to **Databases → Add Database**. Name it e.g. `momogram` and create a user for it, then note the user name and password. You don't need to do anything in phpMyAdmin: the tables are created on the first request.
2. **Edit `config.php`:**
   ```php
   'dsn' => 'mysql:host=localhost;dbname=momogram;charset=utf8mb4',
   'user' => 'the database user',
   'password' => 'its password',
   'invite' => 'something only your family knows',
   ```
   Accounts can only be created with the invite code. Without one, nobody can register. A server takes at most
   10 players (high scores and the app's layouts are made for that many).
3. **Upload the folder.** Use **Files** in Plesk (or FTP) to upload the `server` folder into your web space, e.g. as `httpdocs/momogram`.
4. **Turn on HTTPS.** Use **SSL/TLS Certificates → Let's Encrypt**. The web version of MomoGram can only connect over HTTPS.
5. **Connect the app.** In MomoGram, go to **Options → Server**, enter the address without `https://` (it is always HTTPS; e.g. `example.com/momogram`) and tap **Connect**. Then create an account with the invite code. On your other devices, log in with the same name and password.

The first account created is the admin. The admin can delete any pack on the server (everyone else only their own) and, under Options → Server → Accounts:
- **create accounts** (no invite code needed: with the invite code removed from `config.php` after your own account exists, this is the only way in),
- set a **new password** for someone who forgot theirs (logs that account out on all devices except the admin's own current one),
- **lock** an account (logged out everywhere, can't log in or sync; its progress stays) and unlock it again,
- **delete** an account with its progress (packs it uploaded stay).

The admin's own account can't be locked or deleted. Under Options → Server the admin can also stop the server taking play recordings; the players keep their option, and their recordings start again when it's switched back on.

## Where the data goes

Uploaded packs and the SQLite file live in `data_dir` (`config.php`), inside a folder with a random name, so nothing
can be fetched by guessing its address. The default is a folder `momogram-data` **beside** the web root: with
`httpdocs/momogram/api.php` that is `momogram-data` next to `httpdocs`, out of reach of the web. PHP must be able
to create it; if your host doesn't allow that, create it yourself or set `data_dir` to another writable folder
outside `httpdocs`.

Servers set up before MomoGram 0.48 keep their data in `server/data`. As long as that folder holds the installation
(its `key.php`), it stays in use: updating only means uploading the new `api.php`. Apache hides `server/data`
through its `.htaccess`; nginx doesn't, so on nginx move the folder out and set `data_dir`. The server writes a
warning to the PHP error log when its data folder can be reached from the web.

## Good to know

- **Updating:** upload the new `api.php`, `telemetry.php` and `reports.php` (keep your `config.php`). Tables a newer version needs are created on the first request.
- **Play recordings (optional):** `telemetry.php` takes the recordings of players who turned on *Help with the difficulty* in the app (off by default): every move of a solved puzzle, with the puzzle. They go to `telemetry/YYYY-MM.ndjson.gz` in the data folder, not into the database. Admins can download them all with `telemetry.php?a=export`; `node tools/recordings.mjs <file>` gives a first look. Recordings are kept 24 months; older monthly files are deleted when new ones come in. Leave the file out (or delete it) to switch this off for everyone.
- **Pack versions:** every pack carries a hidden version (when it was made). The server keeps only the newest version of each pack. A pack on the server can be replaced only by whoever uploaded it first and by the admin. The app shows which packs have a newer version on the server and can update them all at once.
- **Big packs:** they're uploaded in parts that fit the host's `post_max_size`, so big ones with music work too.
- **Playing offline:** progress is joined puzzle by puzzle. The best time and best medal from either device count, so playing offline on two devices loses nothing.
- **High scores** are worked out from the players' saves each time they're opened; nothing extra is stored. PixELO is
  replayed on the server the same way as in the app: one rated solve per puzzle, the first one.
- **Logins:** after 20 failed logins from one address, or 10 for one account name, in 15 minutes, logins wait a while. Behind Cloudflare the player's own address counts (`CF-Connecting-IP`, trusted only from Cloudflare's addresses). Passwords are 6 to 72 characters.
- **Daily nonogram:** drawn once per day and kept as a file; each size is sorted from easiest to hardest with the difficulty numbers the import writes into the packs (packs imported before 0.65 come last until they are imported again).
- **Backups:** back up the database and the data folder (`data_dir`).

## How packs are stored

Packs uploaded by MomoGram 0.22 or later are kept as their `pack.json` plus their files, each file once by its
SHA-1 in `blobs/`: the same title song in nine packs takes the space of one, and a file the server has already is
not uploaded again. Files no pack uses any more are removed a day later. Downloading can leave out the music
(and fetch it later). Packs uploaded by older versions stay single zip files until they are uploaded again.
