-- Given a user-defined schema over a raw JSON changelog, returns the
-- schema elements of the latest set of live documents in the collection.
--   timestamp: The Firestore timestamp at which the event took place.
--   operation: One of INSERT, UPDATE, DELETE, IMPORT.
--   event_id: The event that wrote this row.
--   <schema-fields>: This can be one, many, or no typed-columns
--                    corresponding to fields defined in the schema.
SELECT
  document_name,
  document_id,
  timestamp,
  operation,
  customer_name,
  customer_address_city,
  customer_address_location
FROM
  (
    SELECT
      document_name,
      document_id,
      timestamp,
      operation,
      operation = "DELETE" AS is_deleted,
      JSON_EXTRACT_SCALAR(data, '$.customer.name') AS customer_name,
      JSON_EXTRACT_SCALAR(data, '$.customer.address.city') AS customer_address_city,
      JSON_EXTRACT(data, '$.customer.address.geo') AS customer_address_location
    FROM
      `test.test_dataset.test_table` QUALIFY RANK() OVER(
        PARTITION BY document_name
        ORDER BY
          timestamp DESC
      ) = 1
  )
WHERE
  NOT is_deleted
GROUP BY
  document_name,
  document_id,
  timestamp,
  operation,
  customer_name,
  customer_address_city,
  customer_address_location
