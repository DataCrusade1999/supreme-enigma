locals {
  # Dev's and stage's values are copied from their accounts: the /bgm-looper/account/cms_*_arn
  # parameters, and the CloudFront domain from infra/<env>/app. None is a secret: signing in
  # takes a certificate from the owner's CA.
  instances = {
    dev = {
      port             = 13371
      branch           = "dev"
      signers          = "dev"
      media_bucket     = "bgm-looper-cms-media-dev-624586968135"
      media_url        = "https://d2tkxxagy9jng7.cloudfront.net"
      trust_anchor_arn = "arn:aws:rolesanywhere:us-east-1:624586968135:trust-anchor/1048820d-61f0-4949-a926-d2741826e68f"
      profile_arn      = "arn:aws:rolesanywhere:us-east-1:624586968135:profile/81a38553-952e-4871-bfc8-380d601a7d7e"
      role_arn         = "arn:aws:iam::624586968135:role/bgm-looper-cms-instance"
      more             = ""
    }
    stage = {
      port             = 13372
      branch           = "stage"
      signers          = "stage"
      media_bucket     = "bgm-looper-cms-media-stage-792682047320"
      media_url        = "https://d2z4g18j8qqz78.cloudfront.net"
      trust_anchor_arn = "arn:aws:rolesanywhere:us-east-1:792682047320:trust-anchor/93fd7bf7-7976-456d-a628-3ca64fe32260"
      profile_arn      = "arn:aws:rolesanywhere:us-east-1:792682047320:profile/c3aae9e3-3114-4e62-8e6c-a82615552a2b"
      role_arn         = "arn:aws:iam::792682047320:role/bgm-looper-cms-instance"
      more             = ""
    }
    prod = {
      port             = 13373
      branch           = "main"
      signers          = "stage main"
      media_bucket     = "bgm-looper-cms-media-223376380711"
      media_url        = "https://d1ohzta970s3mt.cloudfront.net"
      trust_anchor_arn = data.aws_ssm_parameter.account["cms_trust_anchor_arn"].insecure_value
      profile_arn      = data.aws_ssm_parameter.account["cms_profile_arn"].insecure_value
      role_arn         = data.aws_ssm_parameter.account["cms_role_arn"].insecure_value
      more             = "BACKUP_BUCKET=portfolio-data-223376380711\n"
    }
  }

  # What server/setup.sh reads. Shell syntax: the instances' scripts source them.
  env_files = merge(
    { "caddy.env" = "VPN_PRIVATE_IP=${local.vpn_ip}\n" },
    { for name, i in local.instances : "cms-${name}.env" => <<-EOT
      INSTANCE=${name}
      PORT=${i.port}
      BRANCH=${i.branch}
      SIGNERS="${i.signers}"
      MEDIA_BUCKET=${i.media_bucket}
      MEDIA_URL=${i.media_url}
      TRUST_ANCHOR_ARN=${i.trust_anchor_arn}
      PROFILE_ARN=${i.profile_arn}
      ROLE_ARN=${i.role_arn}
      ${i.more}
    EOT
    }
  )

  server_dir = "${path.module}/server"
  server_files = merge(
    {
      for f in fileset(local.server_dir, "**") : f => file("${local.server_dir}/${f}")
      if !startswith(f, "test/") && !startswith(basename(f), "check-")
    },
    { "requirements.txt" = file("${path.module}/../vpn/agent/requirements.txt") }
  )

  boot_files = {
    "/etc/dnf/automatic.conf"                   = ["automatic.conf", "0644"]
    "/etc/ssh/sshd_config.d/40-pq-kex.conf"     = ["40-pq-kex.conf", "0600"]
    "/etc/systemd/system/needs-restart.service" = ["needs-restart.service", "0644"]
    "/etc/systemd/system/needs-restart.timer"   = ["needs-restart.timer", "0644"]
    "/usr/local/sbin/cms-bootstrap.sh"          = ["bootstrap.sh", "0700"]
  }

  files = concat(
    [for f, content in local.server_files : { path = "/opt/cms/setup/${f}", content = content, permissions = "0644" }],
    [for f, content in local.env_files : { path = "/etc/cms/${f}", content = content, permissions = "0644" }],
    [for target, f in local.boot_files : { path = target, content = file("${path.module}/boot/${f[0]}"), permissions = f[1] }],
  )

  cloud_config = {
    # LF line endings, so a plan on Windows makes the same bytes as one on Linux.
    write_files = [for f in local.files : merge(f, { content = replace(f.content, "\r\n", "\n"), owner = "root:root" })]
    runcmd      = [["/usr/local/sbin/cms-bootstrap.sh", local.bastion_ip]]
  }

  # JSON is YAML, and needs no care with indentation or quotes. Compressed once as a whole:
  # Oracle counts the base64, and file by file it would come to almost the limit.
  user_data = base64gzip("#cloud-config\n${jsonencode(local.cloud_config)}")
}
