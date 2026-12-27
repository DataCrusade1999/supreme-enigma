output "data_bucket_name" {
  value = aws_s3_bucket.data.bucket
}

output "lambda_function_name" {
  value = aws_lambda_function.this.function_name
}

output "cms_media_bucket_name" {
  value = aws_s3_bucket.cms_media.bucket
}

output "cms_media_domain" {
  value = aws_cloudfront_distribution.cms_media.domain_name
}
