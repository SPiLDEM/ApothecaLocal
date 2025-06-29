**Database Scheme**
appointments
id (uuid) — Primary Key
user_id (uuid) — Foreign Key → auth.users.id
title (text)
subtitle (text)
icon (text)
color (text)
created_at (timestamptz)
updated_at (timestamptz)
date (date)
time (text)
reason (text)
status (text)
clinic_id (uuid) — Foreign Key → clinics.id

patients
id (uuid) — Primary Key
full_name (text)
phone (text)
birthdate (date)
gender (text)
address (text)
user_id (uuid) — Foreign Key → auth.users.id

clinics
id (uuid) — Primary Key
name (text)
address (text)
latitude (float8)
longitude (float8)

prescriptions
id (uuid) — Primary Key
user_id (uuid) — Foreign Key → auth.users.id
name (text)
details (text)
icon (text)
color (text)
last_updated (timestamptz)

billings
id (uuid) — Primary Key
user_id (uuid) — Foreign Key → auth.users.id
title (text)
amount (numeric)
due_date (date)
status (text)
description (text)

Relationships to auth.users.id
The following tables reference auth.users.id:
appointments.user_id

patients.user_id

prescriptions.user_id

billings.user_id
