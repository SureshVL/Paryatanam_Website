# Hostinger VPS Permanent Media Storage Setup (`https://paryatanambharati.com`)

This standalone receiver has **zero npm dependencies** (uses built-in Node 18+ APIs) and stores your uploaded photos + `site-media.json` manifest permanently on your VPS disk.

## 1. Copy `server.mjs` and create a persistent media folder on your VPS

```bash
sudo mkdir -p /var/www/paryatanam-media/site-photos
sudo chown -R $USER:$USER /var/www/paryatanam-media
```

Copy `vps-media-server/server.mjs` into `/var/www/project/Paryatanam_Website/vps-media-server/server.mjs` (or pull from your Git repo).

## 2. Generate a secret token and start the receiver with PM2

```bash
export VPS_MEDIA_TOKEN="$(openssl rand -hex 32)"
echo "Your VPS_MEDIA_TOKEN is: $VPS_MEDIA_TOKEN"
export VPS_PUBLIC_BASE_URL="https://paryatanambharati.com"
export VPS_MEDIA_DIR="/var/www/paryatanam-media"

# Start with PM2 (or node server.mjs)
pm2 start /var/www/project/Paryatanam_Website/vps-media-server/server.mjs --name paryatanam-media --update-env
pm2 save
```

## 3. Add Nginx routes to `/etc/nginx/sites-enabled/paryatanam-bharati`

Paste the contents of `nginx-media.conf` inside your HTTPS `server { ... }` block, then reload Nginx:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

Verify your VPS receiver is live:

```bash
curl https://paryatanambharati.com/media-api/health
```

## 4. Connect AI Studio to your VPS

In AI Studio **Settings → Secrets**, add these two server-side secrets:
- `VPS_MEDIA_URL` = `https://paryatanambharati.com`
- `VPS_MEDIA_TOKEN` = *(the hex token printed in step 2)*
