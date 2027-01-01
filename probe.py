import json, os, oci
config = oci.config.from_file(profile_name="personal-oci")
token = open(config["security_token_file"]).read()
signer = oci.auth.signers.SecurityTokenSigner(token, oci.signer.load_private_key_from_file(config["key_file"]))
net = oci.core.VirtualNetworkClient({"region": config["region"]}, signer=signer)
p = json.loads(os.popen("aws ssm get-parameter --name /bgm-looper/terraform/oci_compartment_id --output json").read())
vcn = net.list_vcns(p["Parameter"]["Value"]).data[0]
print("read: found the VCN", vcn.display_name)
try:
    # The name it already has, so nothing changes even if Oracle allows it.
    net.update_vcn(vcn.id, oci.core.models.UpdateVcnDetails(display_name=vcn.display_name))
except oci.exceptions.ServiceError as e:
    print("write: refused,", e.status, e.code)
    raise SystemExit(0 if e.status in (401, 403, 404) else 1)
raise SystemExit("write: ALLOWED")
