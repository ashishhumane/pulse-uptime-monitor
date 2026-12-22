CREATE TABLE seq (n INT PRIMARY KEY);
INSERT INTO seq WITH RECURSIVE s AS (SELECT 1 n UNION ALL SELECT n+1 FROM s WHERE n<1000) SELECT n FROM s;
SET @t=UNIX_TIMESTAMP()*1000;
INSERT INTO users(id,email) SELECT n,CONCAT(n,'@example.test') FROM seq WHERE n<=100;
INSERT INTO sessions(uid,token,expires) SELECT id,SHA2(LPAD(id,64,'0'),256),@t+7200000 FROM users;
INSERT INTO monitors(id,owner_id,url,period,due,paused,status) SELECT n,CEIL(n/10),CONCAT('https://example.test/',n),60,@t,1,'Up' FROM seq;
INSERT INTO probes(mid,ts,ok,ms,detail) SELECT a.n,@t-b.n*60000,1,80+MOD(b.n,100),'HTTP 200' FROM seq a CROSS JOIN seq b;
DROP TABLE seq;
ANALYZE TABLE probes;
SELECT COUNT(*) AS probe_count FROM probes;
EXPLAIN ANALYZE SELECT AVG(ok)*100 FROM probes IGNORE INDEX(mid,probe_expiry) WHERE mid=1 AND ts>=@t-86400000;
EXPLAIN ANALYZE SELECT AVG(ok)*100 FROM probes WHERE mid=1 AND ts>=@t-86400000;

