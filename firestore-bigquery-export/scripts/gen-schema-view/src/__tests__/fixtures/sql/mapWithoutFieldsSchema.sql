SELECT
  document_name,
  document_id,
  timestamp,
  operation,
  JSON_EXTRACT(data, '$.profile') AS profile
FROM
  `test.test_dataset.test_table`
