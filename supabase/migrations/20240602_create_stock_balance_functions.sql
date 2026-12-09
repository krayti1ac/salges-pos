CREATE OR REPLACE FUNCTION decrement_stock(product_id UUID, quantity NUMERIC)
RETURNS VOID AS $$
BEGIN
  UPDATE products SET stock = stock - quantity WHERE id = product_id;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION increment_balance(client_id UUID, amount NUMERIC)
RETURNS VOID AS $$
BEGIN
  UPDATE clients SET balance = balance + amount WHERE id = client_id;
END;
$$ LANGUAGE plpgsql;
