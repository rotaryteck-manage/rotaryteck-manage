UPDATE app_permission_profiles SET permissions=json_insert(permissions,'$[#]','schedule.daily.deleteDay')
 WHERE id='supervisor' AND NOT EXISTS(SELECT 1 FROM json_each(permissions) WHERE value='schedule.daily.deleteDay');
