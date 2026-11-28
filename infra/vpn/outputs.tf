output "public_ip" {
  value = oci_core_instance.vpn.public_ip
}

output "private_ip" {
  value = oci_core_instance.vpn.private_ip
}

output "instance_id" {
  value = oci_core_instance.vpn.id
}

output "bastion_id" {
  value = oci_bastion_bastion.vpn.id
}
