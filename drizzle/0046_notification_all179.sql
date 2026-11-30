-- A former full selection becomes a live all-employees audience.
-- Preserve partial selections and unidentifiable historical intent.
WITH rules AS (
 SELECT r.key AS position,r.value AS rule,
  julianday(COALESCE(json_extract(r.value,'$.updatedAt'),json_extract(r.value,'$.createdAt'))) AS saved_at
 FROM state_records s,json_each(s.body) r
 WHERE s.record_key='["root","notificationRules"]' AND s.body IS NOT NULL
), converted AS (
 SELECT position,CASE WHEN json_extract(rule,'$.recipientMode')='selected'
 AND json_extract(rule,'$.type')<>'leave'
 AND (SELECT COUNT(*) FROM employees WHERE status='active')>=2
 AND (
  NOT EXISTS(SELECT 1 FROM employees e WHERE e.status='active' AND NOT EXISTS(SELECT 1 FROM json_each(rule,'$.recipientIds') i WHERE CAST(i.value AS TEXT)=CAST(e.id AS TEXT)))
  OR (saved_at IS NOT NULL
   AND (SELECT COUNT(*) FROM employees e WHERE e.status='active' AND julianday(e.created_at)<=saved_at)>=2
   AND NOT EXISTS(SELECT 1 FROM employees e WHERE e.status='active' AND (julianday(e.created_at) IS NULL OR julianday(e.created_at)<=saved_at) AND NOT EXISTS(SELECT 1 FROM json_each(rule,'$.recipientIds') i WHERE CAST(i.value AS TEXT)=CAST(e.id AS TEXT)))
  )
 ) THEN json_set(rule,'$.recipientMode','all','$.recipientIds',json('[]')) ELSE rule END AS rule
 FROM rules ORDER BY CAST(position AS INTEGER)
), replacement AS (SELECT json_group_array(json(rule)) AS body FROM converted)
UPDATE state_records SET body=(SELECT body FROM replacement),revision=revision+1
WHERE record_key='["root","notificationRules"]' AND body IS NOT NULL
 AND body<>(SELECT body FROM replacement);
UPDATE state_storage_meta SET revision=revision+1 WHERE singleton=1 AND changes()>0;
