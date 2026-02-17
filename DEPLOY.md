# WowRace Deployment Guide

Deploy WowRace as a Tor hidden service.

---

## Prerequisites

- Node.js 18+ (22.x LTS recommended)
- PostgreSQL 14+
- Wownero daemon (`wownerod`) synced
- Wownero wallet RPC (`wownero-wallet-rpc`) running
- Tor installed

---

## Quick Checklist

- [ ] PostgreSQL running, database + user created
- [ ] `.env` configured with real credentials
- [ ] `wownerod` synced and listening on RPC port
- [ ] `wownero-wallet-rpc` running with wallet open
- [ ] `npm install` completed
- [ ] Tor hidden service configured
- [ ] systemd service created and enabled
- [ ] Test: `curl http://localhost:5000/health`

---

## 1. Create Dedicated System User

Don't run this as root or your personal user. Create an isolated service account:

```bash
sudo useradd --system --shell /usr/sbin/nologin --home-dir /home/jw/Programs/wowrace wowrace
```

Since the app already lives at `/home/jw/Programs/wowrace`, set ownership:

```bash
sudo chown -R wowrace:wowrace /home/jw/Programs/wowrace
# Lock down .env (contains passwords)
sudo chmod 640 /home/jw/Programs/wowrace/.env
```

If you want to edit files as your normal user, add yourself to the wowrace group:

```bash
sudo usermod -aG wowrace jw
# Re-login for group to take effect, or: newgrp wowrace
```

---

## 2. PostgreSQL Setup

PostgreSQL should already be running. Set up the database and user:

```bash
# Switch to postgres superuser
sudo -u postgres psql
```

In the psql shell:

```sql
-- Create the wowrace database user with a strong password
CREATE USER wowrace WITH PASSWORD 'CHANGE_THIS_TO_SOMETHING_STRONG';

-- Create the database owned by that user
CREATE DATABASE wowrace OWNER wowrace;

-- Connect to the new database to set permissions
\c wowrace

-- The app runs migrations automatically on startup, but it needs
-- permission to create tables. Since wowrace owns the database,
-- it already has CREATE privilege. After first startup (once tables
-- exist), you can optionally lock it down:
--
-- REVOKE CREATE ON SCHEMA public FROM wowrace;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO wowrace;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO wowrace;
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO wowrace;
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO wowrace;

\q
```

Test the connection:

```bash
psql -h localhost -U wowrace -d wowrace -c "SELECT 1;"
```

If `peer` auth fails (common on local connections), edit `pg_hba.conf` to allow password auth:

```bash
# Find the file
sudo -u postgres psql -c "SHOW hba_file;"

# Edit it - find the line for local connections and change 'peer' to 'md5' or 'scram-sha-256'
sudo vim /etc/postgresql/*/main/pg_hba.conf
```

The relevant line should look like:

```
# TYPE  DATABASE        USER            ADDRESS                 METHOD
local   wowrace         wowrace                                 md5
host    wowrace         wowrace         127.0.0.1/32            md5
```

Then reload:

```bash
sudo systemctl reload postgresql
```

---

## 3. Configure Environment

```bash
cd /home/jw/Programs/wowrace
cp .env.example .env
```

Edit `.env` with your actual values:

```bash
sudo vim .env
```

Key settings to change:

```ini
# MUST change these:
DB_PASSWORD=your_actual_strong_password
SESSION_SECRET=generate_one_with_openssl_rand_hex_32

# Verify these match your daemon/wallet setup:
PRIMARY_RPC_ENDPOINT=http://127.0.0.1:34568
PRIMARY_WALLET_ENDPOINT=http://127.0.0.1:34570
```

Generate a session secret:

```bash
openssl rand -hex 32
```

---

## 4. Install Dependencies

```bash
cd /home/jw/Programs/wowrace
sudo -u wowrace npm install
```

---

## 5. Wownero Daemon & Wallet RPC

### Daemon (wownerod)

The daemon should already be synced and running. Verify:

```bash
curl -s http://127.0.0.1:34568/json_rpc \
  -d '{"jsonrpc":"2.0","id":"0","method":"get_block_count"}' \
  -H 'Content-Type: application/json'
```

You should get a response with `count` matching the current block height.

### Wallet RPC (wownero-wallet-rpc)

The wallet RPC needs to be running with a wallet open. It creates subaddresses for payments and sends payouts:

```bash
wownero-wallet-rpc \
  --wallet-file /path/to/your/wallet \
  --password 'wallet-password' \
  --rpc-bind-port 34570 \
  --rpc-bind-ip 127.0.0.1 \
  --disable-rpc-login \
  --daemon-address 127.0.0.1:34568
```

`--disable-rpc-login` is fine since we bind to localhost only. If you prefer auth, the app would need updating to pass credentials.

Test it:

```bash
curl -s http://127.0.0.1:34570/json_rpc \
  -d '{"jsonrpc":"2.0","id":"0","method":"get_balance","params":{"account_index":0}}' \
  -H 'Content-Type: application/json'
```

You should see a balance response. If the wallet is empty, fund it before accepting bets - it needs funds for payouts.

---

## 6. Tor Hidden Service

WowRace does **not** need to run as root for Tor. Tor runs as its own service and forwards traffic to your app on localhost.

### Configure Tor

```bash
sudo vim /etc/tor/torrc
```

Add:

```
HiddenServiceDir /var/lib/tor/wowrace/
HiddenServicePort 80 127.0.0.1:5000
```

Restart Tor:

```bash
sudo systemctl restart tor
```

Get your .onion address:

```bash
sudo cat /var/lib/tor/wowrace/hostname
```

That's it. Tor handles all the encryption. The app listens on `127.0.0.1:5000` and Tor proxies `.onion:80` to it. No HTTPS, no SSL certs, no nginx needed.

### How it works

```
User (Tor Browser) --> .onion:80 --> Tor daemon --> 127.0.0.1:5000 --> WowRace (Express)
```

The app never touches the network directly. Tor handles everything. The Express session cookies are configured with `secure: false` because the Tor circuit provides its own encryption layer.

---

## 7. systemd Service

Create `/etc/systemd/system/wowrace.service`:

```ini
[Unit]
Description=WowRace Snail Racing
After=network.target postgresql.service tor.service

[Service]
Type=simple
User=wowrace
Group=wowrace
WorkingDirectory=/home/jw/Programs/wowrace
EnvironmentFile=/home/jw/Programs/wowrace/.env
ExecStart=/usr/bin/node src/index.js
Restart=on-failure
RestartSec=10

# Security hardening
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=read-only
PrivateTmp=yes
ReadWritePaths=/home/jw/Programs/wowrace

[Install]
WantedBy=multi-user.target
```

Note: `ProtectHome=read-only` instead of `yes` because the app lives under `/home`. If you move it to `/var/www/wowrace` or `/opt/wowrace`, you can use `ProtectHome=yes`.

Enable and start:

```bash
sudo systemctl daemon-reload
sudo systemctl enable wowrace
sudo systemctl start wowrace
```

Check it's running:

```bash
sudo systemctl status wowrace
sudo journalctl -u wowrace -f
```

You should see:

```
Database connected
Migrations complete
WowRace running on port 5000
```

---

## 8. Verify Everything

```bash
# Health check
curl -s http://localhost:5000/health | python3 -m json.tool

# Landing page
curl -s http://localhost:5000/ | head -20

# Check from Tor (use your .onion address)
torsocks curl -s http://YOUR_ONION.onion/ | head -20
```

---

## Updating

```bash
cd /home/jw/Programs/wowrace

# Pull latest code (however you deploy - git, scp, etc.)
sudo -u wowrace git pull  # if using git

# Install any new dependencies
sudo -u wowrace npm install

# Restart (migrations run automatically on startup)
sudo systemctl restart wowrace

# Verify
sudo journalctl -u wowrace -n 20
```

---

## Monitoring

### Logs

```bash
# Follow live logs
sudo journalctl -u wowrace -f

# Last 100 lines
sudo journalctl -u wowrace -n 100

# Logs since last boot
sudo journalctl -u wowrace -b
```

### Health endpoint

```bash
curl http://localhost:5000/health
```

Returns database status, wallet connectivity, daemon block height.

### Database inspection

```bash
sudo -u postgres psql -d wowrace

-- Current/recent races
SELECT race_number, status, winner_snail, created_at FROM races ORDER BY race_number DESC LIMIT 10;

-- Pending payouts
SELECT * FROM payouts WHERE status = 'pending';

-- Active bets
SELECT r.race_number, b.snail, b.is_house, b.amount FROM bets b JOIN races r ON r.id = b.race_id WHERE r.status IN ('betting', 'racing');
```

---

## Database Backup

### Manual backup

```bash
sudo -u postgres pg_dump wowrace | gzip > /var/backups/wowrace_$(date +%Y%m%d_%H%M%S).sql.gz
```

### Automated daily backup with systemd

Create `/etc/systemd/system/wowrace-backup.service`:

```ini
[Unit]
Description=WowRace Database Backup

[Service]
Type=oneshot
User=postgres
ExecStart=/bin/bash -c 'pg_dump wowrace | gzip > /var/backups/wowrace_$(date +%%Y%%m%%d_%%H%%M%%S).sql.gz'
```

Create `/etc/systemd/system/wowrace-backup.timer`:

```ini
[Unit]
Description=Daily WowRace backup

[Timer]
OnCalendar=*-*-* 03:00:00
RandomizedDelaySec=900
Persistent=true

[Install]
WantedBy=timers.target
```

Enable:

```bash
sudo mkdir -p /var/backups
sudo systemctl enable --now wowrace-backup.timer
```

Clean old backups (add to crontab or a timer):

```bash
find /var/backups -name "wowrace_*.sql.gz" -mtime +30 -delete
```

### Restore

```bash
sudo -u postgres psql -d wowrace < <(gunzip -c /var/backups/wowrace_YYYYMMDD_HHMMSS.sql.gz)
```

---

## Troubleshooting

### App won't start

```bash
# Check logs
sudo journalctl -u wowrace -n 50

# Common issues:
# - "Database connection failed" → check DB_PASSWORD in .env, check pg_hba.conf
# - "EADDRINUSE" → something else on port 5000 (check: ss -tlnp | grep 5000)
# - "Cannot find module" → run npm install
```

### Database connection refused

```bash
# Is postgres running?
sudo systemctl status postgresql

# Can you connect manually?
psql -h localhost -U wowrace -d wowrace -c "SELECT 1;"

# Check pg_hba.conf allows the connection method
sudo -u postgres psql -c "SHOW hba_file;"
```

### Wallet RPC errors

```bash
# Is wallet-rpc running?
curl -s http://127.0.0.1:34570/json_rpc \
  -d '{"jsonrpc":"2.0","id":"0","method":"get_balance","params":{"account_index":0}}' \
  -H 'Content-Type: application/json'

# Common: wallet-rpc crashed or wallet file locked
# Check: is wownerod fully synced? wallet-rpc needs a synced daemon
```

### Tor not working

```bash
# Is tor running?
sudo systemctl status tor

# Does the hidden service directory exist?
sudo ls -la /var/lib/tor/wowrace/

# Check tor logs
sudo journalctl -u tor -n 30

# Common: torrc syntax error, or HiddenServiceDir permissions wrong
# Tor creates the directory itself - don't create it manually
```

### Races not progressing

The game loop polls the daemon every 10 seconds. If races aren't progressing:

```bash
# Check daemon is responding
curl -s http://127.0.0.1:34568/json_rpc \
  -d '{"jsonrpc":"2.0","id":"0","method":"get_block_count"}' \
  -H 'Content-Type: application/json'

# Check health endpoint for daemon status
curl -s http://localhost:5000/health | python3 -m json.tool

# If daemon is syncing, races won't process until it's caught up
```

### Payouts stuck in pending

```bash
# Check pending payouts
sudo -u postgres psql -d wowrace -c "SELECT * FROM payouts WHERE status IN ('pending','processing');"

# Check wallet balance - needs funds to send payouts
curl -s http://127.0.0.1:34570/json_rpc \
  -d '{"jsonrpc":"2.0","id":"0","method":"get_balance","params":{"account_index":0}}' \
  -H 'Content-Type: application/json'

# Payouts process every 60 seconds. Check logs for errors:
sudo journalctl -u wowrace | grep -i payout
```

---

## Firewall

The app only needs to listen on localhost. Tor handles external access. Lock everything down:

```bash
# If using ufw:
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh
# Don't open port 5000 - Tor accesses it via localhost
sudo ufw enable
```

Port 5000 should **never** be exposed to the internet. Only Tor (running locally) connects to it.

---

## Optional: Move to /opt or /var/www

If you prefer a more standard location:

```bash
sudo mv /home/jw/Programs/wowrace /opt/wowrace
sudo chown -R wowrace:wowrace /opt/wowrace
# Update paths in wowrace.service and .env accordingly
```

Then you can use `ProtectHome=yes` in the service file for stronger isolation.
