SELECT
  document_name,
  document_id,
  timestamp,
  operation,
  JSON_EXTRACT_SCALAR(data, '$.customer.name') AS customer_name,
  JSON_EXTRACT_SCALAR(data, '$.customer.address.city') AS customer_address_city,
  JSON_EXTRACT(data, '$.customer.address.geo') AS customer_address_location
FROM
  `test.test_dataset.test_table`
