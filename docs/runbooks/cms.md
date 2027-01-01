# Runbook — CMS server (Oracle Cloud)

One Oracle VM runs three copies of Strapi behind Caddy:

| Instance | Address | User | Follows | AWS account |
|---|---|---|---|---|
| dev | https://cms.dev.ashutosh-pandey.com | `cms-dev` | the `dev` image | 624586968135 |
| stage | https://cms.stage.ashutosh-pandey.com | `cms-stage` | the `stage` image | 792682047320 |
| prod | https://cms.ashutosh-pandey.com | `cms-prod` | the `main` image | 223376380711 |

`infra/cms/` is its Terraform, `infra/cms/server/` what runs on it, and the design is
`docs/superpowers/specs/2026-12-16-strapi-cms-design.md`. The site keeps its last content
when this server is down, so nothing here is urgent.

GitHub Actions plans and applies the stack (`terraform.yml`), last, from `main`. Run
`scripts/ops.sh` from Git Bash; `ops.sh login all` signs in to AWS and Oracle first. It
reaches the server only through the VPN's Bastion.

## Is it healthy?

```bash
scripts/ops.sh cms status
```

From anywhere, `/api/version` says which image runs. It equals the branch's build key:

```bash
curl https://cms.dev.ashutosh-pandey.com/api/version
bash .github/scripts/cms-build-key.sh origin/dev
```

`/admin` answers 404 and `/api/…` without a token 401 from the internet. Both are right.

## The admin panels

Connect to the VPN and open `/admin` on an instance's address. Each has its own account, with
its password in the password manager.

**Write content in production.** It is copied from there to dev and stage
([below](#copy-productions-content)), never back, and only production is backed up.

A 404 on the VPN means the device got the public address. `nslookup cms.ashutosh-pandey.com`
has to say `10.0.1.10`. If it doesn't:

- Pi-hole is off: `scripts/ops.sh pihole status`, then `pihole on`.
- The old answer is still cached, for up to 5 minutes after connecting: `ipconfig /flushdns` in an
  administrator's terminal.
- The browser asks another DNS service: turn its "secure DNS" off.

If `nslookup` is right and the page doesn't load, the device may send only some addresses
through the VPN: a split tunnel needs `10.0.1.10/32` in the VPN dashboard's list.
`scripts/ops.sh health --deep` checks the firewall rule on the VPN server.

After the first sign-up, Strapi's "Tell us a bit more about yourself" page stays where it is when
`analytics.strapi.io` is blocked, by Pi-hole or an ad blocker. The account exists: open `/admin/`.

A forgotten password, as the instance's user on the server (`cms ssh`); it asks for both:

```bash
cd / && sudo -u cms-prod XDG_RUNTIME_DIR=/run/user/2003 podman exec -it cms node_modules/.bin/strapi admin:reset-user-password
```

## API tokens

The site reads each instance with two tokens, `site` for what is published and `draft` for
drafts too. Caddy refuses every other request, also while a token is missing. To make or
replace one: in the instance's panel, Settings → API Tokens → Create new API Token, name
`site` or `draft`, duration Unlimited, type Read-only. Copy it, then in a terminal of your own:

```bash
scripts/ops.sh cms token dev site      # dev, stage or prod; site or draft
```

It stores the token in that account's Parameter Store (`/cms/SITE_TOKEN`, `/cms/DRAFT_TOKEN`)
and restarts the instance, which gives it to Caddy. Then delete the old token in the panel.

## First certificates, and the yearly renewal

Each instance signs in to its own AWS account with a certificate from the offline CA,
valid for 365 days. AWS sends an email 45 days before one expires. Get the CA key from the
password manager, then, in a terminal of your own:

```bash
scripts/ops.sh cms sign            # or: cms sign dev
```

Paste the key when it asks. It isn't shown, and it is deleted before the certificates are
sent. On a new server, sign for `dev` first and look at `cms status` before the others.
After a renewal nothing has to restart: the next sign-in, within 30 minutes, uses it.

## Changing the server's files

First boot is the only time the server reads `infra/cms/boot/` and Terraform's settings.

- **`infra/cms/server/`** (Caddy's rules, scripts, containers): `scripts/ops.sh cms install`,
  from the commit you want. Caddy restarts at once, a changed container within 5 minutes.
- **The settings in `infra/cms/locals.tf`**: change them there, then make the same edit on
  the server in `/etc/cms/cms-<instance>.env` and run `cms install`.
- **The VPN server got another private address** (after a rebuild): `VPN_PRIVATE_IP` in
  `/etc/cms/caddy.env`, then `sudo systemctl restart caddy`. Until then the admin panel
  answers 404 over the VPN.
- **The Bastion got another address**: nothing to do here. The next `Terraform` run of the
  `cms` stack changes the firewall rule that names it.

## Restore production's backup

Production's database is saved every night and before every update. This puts the newest backup
in place, with the accounts and tokens it had then. To lose nothing since, save first:

```bash
scripts/ops.sh cms ssh
cd / && sudo runuser -u cms-prod -- /opt/cms/instance/cms-backup.sh     # only if it is worth keeping
cd / && sudo runuser -u cms-prod -- /opt/cms/instance/cms-restore.sh
```

The database it replaces stays in `state/replaced/` in the instance's home until the next restore.

**A backup has the list of pictures, not the picture files.** The bucket keeps a deleted file for
30 days. After a restore that lists a deleted picture again, bring its files back with the end of
its address (Strapi stores several sizes, `thumbnail_…` and so on, which this includes):

```bash
bucket=bgm-looper-cms-media-223376380711 picture=my_photo_5cb5af0875.jpg
aws s3api list-object-versions --bucket "$bucket" --profile personal --region us-east-1 --output json |
  jq -r --arg p "$picture" '.DeleteMarkers[]? | select(.IsLatest and (.Key | endswith($p))) | "\(.Key) \(.VersionId)"' | tr -d '\r' |
  while read -r key version; do
    aws s3api delete-object --bucket "$bucket" --key "$key" --version-id "$version" \
      --profile personal --region us-east-1 >/dev/null </dev/null && echo "back: $key"
  done
```

After 30 days the files are gone for good, so keep the originals of your pictures.

## Copy production's content

```bash
scripts/ops.sh cms ssh -- sudo /opt/cms/cms-copy.sh dev      # or stage
```

**Everything written on dev or stage is replaced**, pictures included. Its accounts and tokens
stay. It refuses when the content types differ, and fails if all of production's pictures
together are under 1 KB (`strapi export` crashes).

## An instance doesn't start

```bash
scripts/ops.sh cms ssh
sudo journalctl _UID=2001 -n 100          # 2001 dev, 2002 stage, 2003 prod
sudo journalctl -u caddy -n 50            # certificates from Let's Encrypt
sudo ausearch -m avc -ts boot             # SELinux
```

- *can't read Parameter Store*, *AWS gave no usable credentials*: the certificate, or the
  role in `infra/modules/cms-identity`.
- *has no signature from*: the image wasn't promoted. Get that branch's `CMS image` run green.
- *couldn't delete image*, or `cms status` counts more than two images: an instance keeps the
  one that runs and the last known good one, 2 GB each. `podman images`, as its user, lists them.
- *doesn't get healthy*: the image is at fault, and the instance went back to the one before
  it. It won't try that image again until the branch has another, or you delete
  `state/refused` in the instance's home, as its user.

If first boot itself stopped early (`cloud-init` FAIL, or `dnf-automatic.timer` not active),
run all of it again; it can run any number of times. `cloud-init` keeps saying FAIL, because
it reports the first run.

```bash
scripts/ops.sh cms ssh -- sudo /usr/local/sbin/cms-bootstrap.sh
```

Let's Encrypt gives 5 identical certificates a week. Repair this server with `cms install`;
don't rebuild it to try something.

## "Out of host capacity" in the Terraform run

Oracle has no free Arm machine at that moment. Nothing is broken. Run it again later:

```bash
gh workflow run terraform.yml --ref main -f stack=cms
```

## Rebuild

After Oracle reclaimed the server, or when it can't be repaired. Dev and stage lose their
users and tokens; production's come back with its backup, and pictures are in S3.
The VPN server has to exist, running or stopped: the stack looks up its address.

1. If production still runs, save it: `scripts/ops.sh cms ssh`, then
   `cd / && sudo runuser -u cms-prod -- /opt/cms/instance/cms-backup.sh`.
2. If the server still exists, delete it. Terraform refuses to, on purpose:

   ```bash
   oci compute instance terminate --instance-id <id> --preserve-boot-volume false \
     --profile personal-oci --auth security_token --region us-sanjose-1
   ```

   `<id>` is `instance_id` from `AWS_PROFILE=personal terraform -chdir=infra/cms output`.
3. `gh workflow run terraform.yml --ref main -f stack=cms`. It makes a new server and points
   the three names at it.
4. `ssh-keygen -R looper-cms`, then [sign the certificates](#first-certificates-and-the-yearly-renewal).
5. When production is healthy, bring its content back:
   `cd / && sudo runuser -u cms-prod -- /opt/cms/instance/cms-restore.sh`.
6. Copy it to the others: `sudo /opt/cms/cms-copy.sh dev`, then `stage`. Make their admin
   users and tokens again.

## Cut an instance off from AWS

Disable its trust anchor in that account's Roles Anywhere console (us-east-1), and make the
same change in code, or the next apply turns it on again. Production's trust anchor is the
VPN's too: disable the profile `bgm-looper-cms` there instead.
