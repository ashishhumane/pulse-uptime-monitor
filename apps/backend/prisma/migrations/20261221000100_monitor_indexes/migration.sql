CREATE INDEX probe_expiry ON probes (ts);
ALTER TABLE incidents ADD INDEX incident_history (mid, opened), DROP INDEX mid;
ALTER TABLE alerts ADD INDEX alert_delivery_order (mid, channel, sent, id), DROP INDEX mid;
