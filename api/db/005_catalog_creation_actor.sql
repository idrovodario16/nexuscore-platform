-- Existing rows retain unknown attribution; never invent historical creators or dates.
ALTER TABLE business_products
 ADD COLUMN created_by uuid REFERENCES workspace_users(id),
 ADD COLUMN created_by_name text,
 ADD COLUMN created_at timestamptz,
 ADD CONSTRAINT business_products_creation_actor CHECK (
  (created_by IS NULL AND created_by_name IS NULL AND created_at IS NULL) OR
  (created_by IS NOT NULL AND created_by_name IS NOT NULL AND created_at IS NOT NULL)
 );

ALTER TABLE business_customers
 ADD COLUMN created_by uuid REFERENCES workspace_users(id),
 ADD COLUMN created_by_name text,
 ADD COLUMN created_at timestamptz,
 ADD CONSTRAINT business_customers_creation_actor CHECK (
  (created_by IS NULL AND created_by_name IS NULL AND created_at IS NULL) OR
  (created_by IS NOT NULL AND created_by_name IS NOT NULL AND created_at IS NOT NULL)
 );
