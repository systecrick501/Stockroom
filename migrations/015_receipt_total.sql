-- What was paid for the whole stock-in receipt. Unit cost on the movement is that total divided by the quantity received.
alter table stock_movements add column receipt_total numeric(12, 2);
