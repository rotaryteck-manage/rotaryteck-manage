-- 18.7v: cases that never need a fixture can hide the reminder.
ALTER TABLE pcb_projects171 ADD COLUMN no_fixture INTEGER NOT NULL DEFAULT 0;
-- 倉管可操作 PCB、一般員工只能查看；只補缺少的權限，不動其他勾選與自訂權限。
UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','pcb.view')
 WHERE id IN ('warehouse','viewer') AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='pcb.view');
UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','pcb.manage')
 WHERE id='warehouse' AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='pcb.manage');
UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','pcb.stock')
 WHERE id='warehouse' AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='pcb.stock');
UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','pcb.fixture')
 WHERE id='warehouse' AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='pcb.fixture');
UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','pcb.photos')
 WHERE id='warehouse' AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='pcb.photos');
