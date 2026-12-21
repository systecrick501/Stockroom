-- Demo data so the app is useful on first open. Safe to edit or delete from the UI.

insert into app_settings (key, value) values
  ('asset_tag_prefix', 'AT-'),
  ('demo_seeded_at', now()::text);

insert into categories (name) values
  ('Networking'),
  ('Cables & Adapters'),
  ('Laptops & Desktops'),
  ('Peripherals'),
  ('Storage'),
  ('Power & UPS'),
  ('Components'),
  ('Racks & Mounting');

insert into locations (name, description) values
  ('Stockroom – Shelf A', 'Networking gear and cabling'),
  ('Stockroom – Shelf B', 'Peripherals and components'),
  ('Stockroom – Cage', 'Locked cage: laptops, desktops, drives'),
  ('Workbench', 'Bench stock for repairs and builds'),
  ('Van 1 – Field Kit', 'Tech van, restocked weekly'),
  ('Offsite Storage', 'Bulk and overflow');

insert into customers (name, contact_name, email, phone, notes) values
  ('Riverbend Dental Group', 'Maria Alvarez', 'office@riverbenddental.example', '(555) 201-4410', '3 locations, Windows 11 fleet, managed backups'),
  ('Harbor Law Partners', 'Daniel Price', 'it@harborlaw.example', '(555) 310-8822', 'Strict data retention; encrypt all laptops'),
  ('Oakridge Veterinary Clinic', 'Priya Shah', 'priya@oakridgevet.example', '(555) 448-1290', 'Front desk kiosks + imaging PC'),
  ('Summit Accounting LLC', 'Tom Becker', 'tom@summitcpa.example', '(555) 902-7731', 'Seasonal load Jan–Apr; extra loaners'),
  ('Northside Auto Repair', 'Luis Ortega', 'service@northsideauto.example', '(555) 615-3307', 'Shop floor PCs in rugged enclosures'),
  ('Cedar Creek Montessori', 'Hannah Lee', 'admin@cedarcreek.example', '(555) 774-5016', 'Chromebooks + staff laptops');

insert into items (sku, name, description, category_id, location_id, quantity, reorder_threshold, reorder_quantity, unit_cost, barcode, supplier) values
  ('NET-SW24-POE', 'Ubiquiti USW-24-PoE Switch', '24-port managed Gigabit PoE switch', (select id from categories where name = 'Networking'), (select id from locations where name = 'Stockroom – Shelf A'), 3, 2, 2, 379.00, '810010070012', 'Ubiquiti / Ingram Micro'),
  ('NET-U6-PRO', 'Ubiquiti U6 Pro Access Point', 'Wi-Fi 6 ceiling AP, PoE', (select id from categories where name = 'Networking'), (select id from locations where name = 'Stockroom – Shelf A'), 2, 4, 6, 159.00, '810010070029', 'Ubiquiti / Ingram Micro'),
  ('NET-FW-UDM', 'UniFi Dream Machine Pro', 'Gateway/firewall for small offices', (select id from categories where name = 'Networking'), (select id from locations where name = 'Stockroom – Shelf A'), 1, 1, 2, 379.00, '810010070036', 'Ubiquiti / Ingram Micro'),
  ('NET-SFP-10G', '10G SFP+ SR Transceiver', 'Multimode 850nm, LC', (select id from categories where name = 'Networking'), (select id from locations where name = 'Stockroom – Shelf A'), 12, 4, 10, 18.50, '810010070043', 'FS.com'),
  ('CAB-C6-3FT', 'Cat6 Patch Cable 3ft (Blue)', 'Snagless, 10-pack counted as 1', (select id from categories where name = 'Cables & Adapters'), (select id from locations where name = 'Stockroom – Shelf A'), 14, 5, 10, 12.99, '640522711301', 'Monoprice'),
  ('CAB-C6-7FT', 'Cat6 Patch Cable 7ft (Blue)', 'Snagless, 10-pack counted as 1', (select id from categories where name = 'Cables & Adapters'), (select id from locations where name = 'Stockroom – Shelf A'), 4, 5, 10, 16.99, '640522711318', 'Monoprice'),
  ('CAB-C6-BOX', 'Cat6 Bulk Cable 1000ft (CMR)', 'Solid copper riser-rated', (select id from categories where name = 'Cables & Adapters'), (select id from locations where name = 'Offsite Storage'), 2, 1, 2, 189.00, '640522711325', 'Monoprice'),
  ('CAB-USBC-HDMI', 'USB-C to HDMI Adapter', '4K60, aluminum', (select id from categories where name = 'Cables & Adapters'), (select id from locations where name = 'Van 1 – Field Kit'), 9, 6, 12, 14.25, '840006643218', 'Anker'),
  ('CAB-DP-6FT', 'DisplayPort Cable 6ft', 'DP 1.4', (select id from categories where name = 'Cables & Adapters'), (select id from locations where name = 'Stockroom – Shelf B'), 11, 6, 12, 9.75, '840006643225', 'Amazon Business'),
  ('PC-LAT-5450', 'Dell Latitude 5450 (i5, 16GB, 512GB)', 'Standard staff laptop build', (select id from categories where name = 'Laptops & Desktops'), (select id from locations where name = 'Stockroom – Cage'), 3, 2, 4, 1129.00, '884116452001', 'Dell Premier'),
  ('PC-OPT-7020', 'Dell OptiPlex 7020 Micro', 'i5, 16GB, 256GB; front-desk standard', (select id from categories where name = 'Laptops & Desktops'), (select id from locations where name = 'Stockroom – Cage'), 1, 2, 3, 849.00, '884116452018', 'Dell Premier'),
  ('PC-TP-E14', 'Lenovo ThinkPad E14 Gen 6', 'Loaner pool laptop', (select id from categories where name = 'Laptops & Desktops'), (select id from locations where name = 'Stockroom – Cage'), 2, 1, 2, 899.00, '197529001234', 'CDW'),
  ('PER-MON-24', 'Dell P2425H 24" Monitor', 'IPS, USB-C hub', (select id from categories where name = 'Peripherals'), (select id from locations where name = 'Stockroom – Shelf B'), 6, 3, 6, 219.00, '884116453002', 'Dell Premier'),
  ('PER-DOCK-WD19', 'Dell WD19S USB-C Dock', '130W, dual display', (select id from categories where name = 'Peripherals'), (select id from locations where name = 'Stockroom – Shelf B'), 2, 3, 5, 189.00, '884116453019', 'Dell Premier'),
  ('PER-KBM-MK270', 'Logitech MK270 Keyboard/Mouse Combo', 'Wireless', (select id from categories where name = 'Peripherals'), (select id from locations where name = 'Stockroom – Shelf B'), 15, 5, 10, 24.99, '097855070555', 'Amazon Business'),
  ('PER-HS-H390', 'Logitech H390 USB Headset', 'For front desk / softphones', (select id from categories where name = 'Peripherals'), (select id from locations where name = 'Stockroom – Shelf B'), 0, 4, 8, 29.99, '097855070562', 'Amazon Business'),
  ('STO-SSD-1TB', 'Samsung 870 EVO 1TB SATA SSD', '2.5" for upgrades', (select id from categories where name = 'Storage'), (select id from locations where name = 'Workbench'), 7, 4, 8, 89.99, '887276455001', 'Newegg Business'),
  ('STO-NVME-1TB', 'Samsung 990 Pro 1TB NVMe', 'M.2 2280', (select id from categories where name = 'Storage'), (select id from locations where name = 'Stockroom – Cage'), 3, 4, 8, 109.99, '887276455018', 'Newegg Business'),
  ('STO-EXT-4TB', 'WD Elements 4TB External HDD', 'Customer backup rotation', (select id from categories where name = 'Storage'), (select id from locations where name = 'Stockroom – Cage'), 5, 2, 4, 99.00, '718037855001', 'Amazon Business'),
  ('PWR-UPS-1500', 'APC Back-UPS Pro 1500VA', 'BR1500MS2', (select id from categories where name = 'Power & UPS'), (select id from locations where name = 'Offsite Storage'), 2, 2, 3, 229.00, '731304410001', 'APC / Ingram Micro'),
  ('PWR-UPS-BATT', 'APC RBC124 Replacement Battery', 'For BR1500 series', (select id from categories where name = 'Power & UPS'), (select id from locations where name = 'Stockroom – Shelf B'), 1, 2, 4, 89.00, '731304410018', 'APC / Ingram Micro'),
  ('PWR-SURGE-8', 'Tripp Lite 8-Outlet Surge Protector', '12ft cord', (select id from categories where name = 'Power & UPS'), (select id from locations where name = 'Van 1 – Field Kit'), 8, 4, 8, 32.50, '037332410001', 'CDW'),
  ('CMP-RAM-16', 'Crucial 16GB DDR5 SODIMM', '5600MHz', (select id from categories where name = 'Components'), (select id from locations where name = 'Workbench'), 10, 4, 8, 44.99, '649528940001', 'Crucial'),
  ('CMP-PSU-65W', 'Dell 65W USB-C Power Adapter', 'Replacement charger', (select id from categories where name = 'Components'), (select id from locations where name = 'Van 1 – Field Kit'), 3, 5, 10, 39.00, '884116454009', 'Dell Premier'),
  ('RCK-SHELF-1U', '1U Vented Rack Shelf', '19" cantilever', (select id from categories where name = 'Racks & Mounting'), (select id from locations where name = 'Offsite Storage'), 4, 2, 4, 27.00, '037332420001', 'Tripp Lite'),
  ('RCK-PATCH-24', '24-Port Cat6 Patch Panel', '1U, keystone', (select id from categories where name = 'Racks & Mounting'), (select id from locations where name = 'Stockroom – Shelf A'), 2, 1, 2, 45.00, '037332420018', 'Monoprice');

-- Movement history: quantity_after is recomputed below so it agrees with each item's current quantity.
insert into stock_movements (item_id, movement_type, quantity_change, quantity_after, reason, reference, customer_id, user_sub, user_name, created_at)
select i.id, m.movement_type, m.quantity_change, 0, m.reason, m.reference,
       (select id from customers c where c.name = m.customer), 'seed', m.user_name, now() - m.ago
from (values
  ('NET-U6-PRO', 'in', 6, 'Received PO', 'PO-2041', null, 'Jake (demo)', interval '27 days'),
  ('NET-U6-PRO', 'out', -2, 'Install – lobby + exam rooms', 'T-10422', 'Riverbend Dental Group', 'Sam (demo)', interval '20 days'),
  ('NET-U6-PRO', 'out', -2, 'Wi-Fi refresh', 'T-10480', 'Harbor Law Partners', 'Sam (demo)', interval '9 days'),
  ('NET-SW24-POE', 'in', 4, 'Received PO', 'PO-2041', null, 'Jake (demo)', interval '27 days'),
  ('NET-SW24-POE', 'out', -1, 'Closet rebuild', 'T-10422', 'Riverbend Dental Group', 'Sam (demo)', interval '20 days'),
  ('CAB-C6-7FT', 'in', 10, 'Received PO', 'PO-2039', null, 'Jake (demo)', interval '30 days'),
  ('CAB-C6-7FT', 'out', -4, 'Closet rebuild', 'T-10422', 'Riverbend Dental Group', 'Sam (demo)', interval '20 days'),
  ('CAB-C6-7FT', 'out', -2, 'Desk moves', 'T-10501', 'Summit Accounting LLC', 'Alex (demo)', interval '5 days'),
  ('PC-LAT-5450', 'in', 5, 'Received PO', 'PO-2044', null, 'Jake (demo)', interval '18 days'),
  ('PC-LAT-5450', 'out', -2, 'New hire laptops', 'T-10455', 'Harbor Law Partners', 'Alex (demo)', interval '12 days'),
  ('PC-OPT-7020', 'in', 3, 'Received PO', 'PO-2044', null, 'Jake (demo)', interval '18 days'),
  ('PC-OPT-7020', 'out', -2, 'Front desk replacements', 'T-10467', 'Oakridge Veterinary Clinic', 'Sam (demo)', interval '10 days'),
  ('PER-DOCK-WD19', 'out', -2, 'New hire setups', 'T-10455', 'Harbor Law Partners', 'Alex (demo)', interval '12 days'),
  ('PER-DOCK-WD19', 'out', -1, 'Dock failed, replaced', 'T-10512', 'Summit Accounting LLC', 'Alex (demo)', interval '3 days'),
  ('PER-HS-H390', 'out', -3, 'Softphone rollout', 'T-10470', 'Riverbend Dental Group', 'Sam (demo)', interval '8 days'),
  ('PER-HS-H390', 'out', -2, 'Front desk headsets', 'T-10467', 'Oakridge Veterinary Clinic', 'Sam (demo)', interval '6 days'),
  ('PER-HS-H390', 'adjust', -1, 'Cycle count: one unit damaged', '', null, 'Jake (demo)', interval '2 days'),
  ('PER-MON-24', 'out', -2, 'Dual monitor upgrade', 'T-10501', 'Summit Accounting LLC', 'Alex (demo)', interval '5 days'),
  ('STO-NVME-1TB', 'out', -2, 'SSD upgrades', 'T-10433', 'Northside Auto Repair', 'Alex (demo)', interval '15 days'),
  ('STO-NVME-1TB', 'out', -1, 'Imaging PC rebuild', 'T-10490', 'Oakridge Veterinary Clinic', 'Alex (demo)', interval '7 days'),
  ('PWR-UPS-BATT', 'out', -1, 'UPS battery swap', 'T-10475', 'Cedar Creek Montessori', 'Sam (demo)', interval '7 days'),
  ('CMP-PSU-65W', 'out', -2, 'Lost chargers', 'T-10488', 'Harbor Law Partners', 'Sam (demo)', interval '6 days'),
  ('CMP-PSU-65W', 'adjust', -1, 'Cycle count correction', '', null, 'Jake (demo)', interval '2 days'),
  ('CMP-RAM-16', 'in', 8, 'Received PO', 'PO-2046', null, 'Jake (demo)', interval '14 days'),
  ('CMP-RAM-16', 'out', -2, 'RAM upgrades', 'T-10433', 'Northside Auto Repair', 'Alex (demo)', interval '13 days'),
  ('CAB-USBC-HDMI', 'out', -3, 'Conference room kit', 'T-10495', 'Summit Accounting LLC', 'Sam (demo)', interval '4 days'),
  ('STO-EXT-4TB', 'in', 4, 'Received PO', 'PO-2046', null, 'Jake (demo)', interval '14 days'),
  ('STO-EXT-4TB', 'out', -1, 'Backup rotation', 'T-10499', 'Riverbend Dental Group', 'Sam (demo)', interval '4 days'),
  ('PER-KBM-MK270', 'out', -3, 'Front desk kiosks', 'T-10467', 'Oakridge Veterinary Clinic', 'Sam (demo)', interval '10 days'),
  ('NET-SFP-10G', 'adjust', 2, 'Found in van during cycle count', '', null, 'Jake (demo)', interval '1 days')
) as m(sku, movement_type, quantity_change, reason, reference, customer, user_name, ago)
join items i on i.sku = m.sku;

update stock_movements m
set quantity_after = i.quantity - coalesce((
  select sum(m2.quantity_change) from stock_movements m2
  where m2.item_id = m.item_id and (m2.created_at > m.created_at or (m2.created_at = m.created_at and m2.id > m.id))
), 0)
from items i
where i.id = m.item_id;

insert into devices (asset_tag, customer_id, device_type, make, model, serial_number, status, assigned_to, site, purchase_date, warranty_expires, notes)
select d.asset_tag, (select id from customers c where c.name = d.customer), d.device_type, d.make, d.model, d.serial, d.status, d.assigned_to, d.site, d.purchased::date, d.warranty::date, d.notes
from (values
  ('AT-00101', 'Riverbend Dental Group', 'Laptop', 'Dell', 'Latitude 5440', 'DL5440-7HQ2K93', 'active', 'Dr. Maria Alvarez', 'Main Office', '2024-03-12', '2027-03-12', ''),
  ('AT-00102', 'Riverbend Dental Group', 'Desktop', 'Dell', 'OptiPlex 7010', 'DO7010-4JX8L21', 'active', 'Front Desk 1', 'Main Office', '2023-09-01', '2026-09-01', 'Warranty expired – quote replacement'),
  ('AT-00103', 'Riverbend Dental Group', 'Firewall', 'Ubiquiti', 'UDM Pro', 'UDMP-F4E2A911C0', 'active', '', 'Main Office', '2024-01-20', '2026-01-20', ''),
  ('AT-00104', 'Harbor Law Partners', 'Laptop', 'Dell', 'Latitude 5450', 'DL5450-2MN7P44', 'active', 'Daniel Price', 'Downtown', '2026-12-06', '2029-12-06', 'BitLocker escrowed'),
  ('AT-00105', 'Harbor Law Partners', 'Laptop', 'Dell', 'Latitude 5450', 'DL5450-2MN7P45', 'active', 'New Associate', 'Downtown', '2026-12-06', '2029-12-06', 'BitLocker escrowed'),
  ('AT-00106', 'Harbor Law Partners', 'Laptop', 'Lenovo', 'ThinkPad T14 Gen 3', 'PF3XK2LM', 'in_repair', 'Paralegal Pool', 'Downtown', '2022-11-15', '2025-11-15', 'Keyboard replacement – on bench'),
  ('AT-00107', 'Oakridge Veterinary Clinic', 'Desktop', 'Dell', 'OptiPlex 7020 Micro', 'DO7020-9KD3Q10', 'active', 'Front Desk', 'Clinic', '2026-12-08', '2029-12-08', ''),
  ('AT-00108', 'Oakridge Veterinary Clinic', 'Workstation', 'HP', 'Z2 G9', 'HPZ2-5CD2341XYZ', 'active', 'Imaging', 'Clinic', '2023-04-02', '2026-04-02', 'X-ray imaging PC; do not reboot during hours'),
  ('AT-00109', 'Summit Accounting LLC', 'Laptop', 'Lenovo', 'ThinkPad E14 Gen 6', 'PF5LN8QR', 'loaned', 'Seasonal Staff 1', 'Main Office', '2025-12-01', '2028-12-01', 'Loaner – return by 4/30'),
  ('AT-00110', 'Summit Accounting LLC', 'NAS', 'Synology', 'DS923+', 'SYN-23B0QXR7', 'active', '', 'Server Closet', '2024-06-18', '2027-06-18', 'Nightly Hyper Backup to cloud'),
  ('AT-00111', 'Northside Auto Repair', 'Desktop', 'Lenovo', 'ThinkCentre M70q', 'MJ0ABC12', 'active', 'Shop Floor Bay 2', 'Shop', '2023-02-10', '2026-02-10', 'Rugged enclosure'),
  ('AT-00112', 'Northside Auto Repair', 'Printer', 'Brother', 'HL-L6210DW', 'U64321J8N', 'active', 'Service Desk', 'Shop', '2024-08-05', '2025-08-05', ''),
  ('AT-00113', 'Cedar Creek Montessori', 'UPS', 'APC', 'Back-UPS Pro 1500', '3B2211X04567', 'active', '', 'Office Closet', '2022-05-01', '2025-05-01', 'Battery replaced Dec 2026'),
  ('AT-00114', 'Cedar Creek Montessori', 'Laptop', 'Dell', 'Latitude 3440', 'DL3440-8RT6W02', 'retired', '', 'Office', '2020-08-15', '2023-08-15', 'Wiped (NIST 800-88) and recycled'),
  ('AT-00115', null, 'Laptop', 'Lenovo', 'ThinkPad E14 Gen 6', 'PF5LN8QS', 'in_stock', '', 'Stockroom – Cage', '2025-12-01', '2028-12-01', 'Loaner pool – ready')
) as d(asset_tag, customer, device_type, make, model, serial, status, assigned_to, site, purchased, warranty, notes);

insert into device_events (device_id, event_type, from_status, to_status, note, user_sub, user_name, created_at)
select id, 'created', null, status, 'Imported from spreadsheet', 'seed', 'Jake (demo)', now() - interval '30 days' from devices;

insert into device_events (device_id, event_type, from_status, to_status, note, user_sub, user_name, created_at)
select d.id, 'status_change', e.from_status, e.to_status, e.note, 'seed', e.user_name, now() - e.ago
from (values
  ('AT-00106', 'active', 'in_repair', 'Keys sticking; checked in to bench (T-10508)', 'Alex (demo)', interval '4 days'),
  ('AT-00109', 'in_stock', 'loaned', 'Loaned for tax season', 'Sam (demo)', interval '11 days'),
  ('AT-00114', 'active', 'retired', 'End of life; data destruction certificate filed', 'Jake (demo)', interval '16 days')
) as e(asset_tag, from_status, to_status, note, user_name, ago)
join devices d on d.asset_tag = e.asset_tag;

insert into device_events (device_id, event_type, note, user_sub, user_name, created_at)
select d.id, 'note', 'Battery replaced with RBC124 from stock', 'seed', 'Sam (demo)', now() - interval '7 days'
from devices d where d.asset_tag = 'AT-00113';
