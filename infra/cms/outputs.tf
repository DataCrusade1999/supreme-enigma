output "public_ip" {
  value = oci_core_instance.cms.public_ip
}

output "private_ip" {
  value = oci_core_instance.cms.private_ip
}

output "instance_id" {
  value = oci_core_instance.cms.id
}
