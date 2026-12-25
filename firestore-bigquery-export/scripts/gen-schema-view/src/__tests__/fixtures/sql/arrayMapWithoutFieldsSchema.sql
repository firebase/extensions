SELECT
  document_name,
  document_id,
  timestamp,
  operation,
  JSON_EXTRACT(data, '$.items') AS items
FROM
  `test.test_dataset.test_table`
