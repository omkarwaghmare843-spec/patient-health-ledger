-- =====================================================================
-- DEMO DATA ONLY: fictional people. Never load real patient data here.
-- {{DEMO_PASSWORD_HASH}} is replaced by db/migrate.js with a bcrypt hash
-- of the demo password (default: Demo@1234).
-- =====================================================================
SET search_path TO ledger, public;

-- 1. roles
INSERT INTO roles (role_id, role_name, description) VALUES
 (1, 'Admin',          'Manages hospitals, users and system settings'),
 (2, 'Doctor',         'Views records (with consent), diagnoses, prescribes, orders tests'),
 (3, 'Lab Technician', 'Processes lab orders and enters results'),
 (4, 'Nurse/Staff',    'Registers patients, records vitals, schedules appointments'),
 (5, 'Patient',        'Views own records and manages consent');

-- 2. hospitals
INSERT INTO hospitals (hospital_id, name, registration_no, city, state, phone, email) VALUES
 ('a0000000-0000-0000-0000-000000000001', 'Demo City Hospital',      'MH-DEMO-001', 'Pune',   'Maharashtra', '020-00000001', 'contact@citydemo.test'),
 ('a0000000-0000-0000-0000-000000000002', 'Demo Diagnostics Centre', 'MH-DEMO-002', 'Mumbai', 'Maharashtra', '022-00000002', 'contact@diagdemo.test');

-- 3. departments
INSERT INTO departments (department_id, hospital_id, name) VALUES
 ('b0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'General Medicine'),
 ('b0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000001', 'Cardiology'),
 ('b0000000-0000-0000-0000-000000000003', 'a0000000-0000-0000-0000-000000000001', 'Pathology'),
 ('b0000000-0000-0000-0000-000000000004', 'a0000000-0000-0000-0000-000000000002', 'Radiology');

-- 4. users (all share the demo password)
INSERT INTO users (user_id, role_id, hospital_id, full_name, email, phone, password_hash) VALUES
 ('c0000000-0000-0000-0000-000000000001', 1, NULL,                                   'System Admin',     'admin@demo.test',    '9000000001', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000002', 2, 'a0000000-0000-0000-0000-000000000001', 'Dr. Arjun Mehta',  'doctor1@demo.test',  '9000000002', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000003', 2, 'a0000000-0000-0000-0000-000000000001', 'Dr. Kavya Rao',    'doctor2@demo.test',  '9000000003', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000004', 3, 'a0000000-0000-0000-0000-000000000001', 'Rohit Lab',        'lab1@demo.test',     '9000000004', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000005', 4, 'a0000000-0000-0000-0000-000000000001', 'Sneha Nurse',      'nurse1@demo.test',   '9000000005', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000006', 5, NULL,                                   'Priya Sharma',     'patient1@demo.test', '9000000006', '{{DEMO_PASSWORD_HASH}}'),
 ('c0000000-0000-0000-0000-000000000007', 5, NULL,                                   'Rahul Verma',      'patient2@demo.test', '9000000007', '{{DEMO_PASSWORD_HASH}}');

-- 5. doctors
INSERT INTO doctors (doctor_id, user_id, department_id, specialization, license_no, qualification, experience_years) VALUES
 ('d0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', 'b0000000-0000-0000-0000-000000000001', 'General Physician', 'MMC-DEMO-1001', 'MBBS, MD', 12),
 ('d0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003', 'b0000000-0000-0000-0000-000000000002', 'Cardiologist',      'MMC-DEMO-1002', 'MBBS, DM', 8);

-- 6. staff
INSERT INTO staff (staff_id, user_id, department_id, designation, employee_code) VALUES
 ('e0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000004', 'b0000000-0000-0000-0000-000000000003', 'Lab Technician', 'EMP-LAB-01'),
 ('e0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000005', 'b0000000-0000-0000-0000-000000000001', 'Staff Nurse',    'EMP-NUR-01');

-- 7. patients (patient_code PHL-000001.. auto-generated)
INSERT INTO patients (patient_id, user_id, full_name, date_of_birth, gender, blood_group, phone, city, state,
                      emergency_contact_name, emergency_contact_phone, registered_at_hospital) VALUES
 ('f0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000006', 'Priya Sharma', '1990-04-12', 'Female', 'B+', '9000000006', 'Pune',   'Maharashtra', 'Amit Sharma', '9000000106', 'a0000000-0000-0000-0000-000000000001'),
 ('f0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000007', 'Rahul Verma',  '1962-11-30', 'Male',   'O+', '9000000007', 'Pune',   'Maharashtra', 'Neha Verma',  '9000000107', 'a0000000-0000-0000-0000-000000000001'),
 ('f0000000-0000-0000-0000-000000000003', NULL,                                   'Ananya Iyer',  '2012-07-05', 'Female', 'A-', '9000000008', 'Mumbai', 'Maharashtra', 'Ravi Iyer',   '9000000108', 'a0000000-0000-0000-0000-000000000002');

-- 8. allergies
INSERT INTO allergies (patient_id, allergen, reaction, severity) VALUES
 ('f0000000-0000-0000-0000-000000000001', 'Penicillin', 'Skin rash',        'Moderate'),
 ('f0000000-0000-0000-0000-000000000002', 'Peanuts',    'Breathing issues', 'Severe');

-- 9. medical_history
INSERT INTO medical_history (patient_id, history_type, condition_name, since_date, notes, recorded_by) VALUES
 ('f0000000-0000-0000-0000-000000000002', 'Chronic', 'Type 2 Diabetes Mellitus', '2015-01-01', 'On oral medication', 'c0000000-0000-0000-0000-000000000002'),
 ('f0000000-0000-0000-0000-000000000002', 'Chronic', 'Hypertension',             '2018-06-01', NULL,                 'c0000000-0000-0000-0000-000000000002'),
 ('f0000000-0000-0000-0000-000000000001', 'Family',  'Mother - Hypothyroidism',  NULL,         NULL,                 'c0000000-0000-0000-0000-000000000002');

-- 10. appointments
INSERT INTO appointments (appointment_id, patient_id, doctor_id, hospital_id, scheduled_at, status, reason) VALUES
 ('10000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', now() - interval '7 days', 'Completed', 'Diabetes follow-up'),
 ('10000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', now() + interval '2 days', 'Scheduled', 'Fever and fatigue');

-- 11. encounters
INSERT INTO encounters (encounter_id, patient_id, doctor_id, hospital_id, appointment_id, encounter_type, chief_complaint,
                        temperature_c, pulse_bpm, bp_systolic, bp_diastolic, spo2_percent, weight_kg, height_cm, started_at, ended_at) VALUES
 ('20000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001', 'OPD', 'Routine diabetes review, increased thirst',
  36.9, 82, 148, 94, 97, 84.5, 172, now() - interval '7 days', now() - interval '7 days' + interval '30 minutes');

-- 12. diagnoses
INSERT INTO diagnoses (encounter_id, patient_id, doctor_id, icd10_code, description, diagnosis_type) VALUES
 ('20000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'E11.9', 'Type 2 diabetes mellitus', 'Confirmed'),
 ('20000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'I10',   'Essential hypertension',   'Confirmed');

-- 13. medications
INSERT INTO medications (medication_id, generic_name, brand_name, form, strength) VALUES
 ('30000000-0000-0000-0000-000000000001', 'Metformin',   'Glycomet', 'Tablet', '500 mg'),
 ('30000000-0000-0000-0000-000000000002', 'Amlodipine',  'Amlong',   'Tablet', '5 mg'),
 ('30000000-0000-0000-0000-000000000003', 'Paracetamol', 'Dolo',     'Tablet', '650 mg');

-- 14. prescriptions
INSERT INTO prescriptions (prescription_id, encounter_id, patient_id, doctor_id, advice) VALUES
 ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'Low-salt, low-sugar diet. Walk 30 min daily.');

-- 15. prescription_items
INSERT INTO prescription_items (prescription_id, medication_id, dosage, frequency, duration_days, instructions) VALUES
 ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', '1 tablet', '1-0-1', 30, 'After food'),
 ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', '1 tablet', '1-0-0', 30, 'Morning');

-- 16. lab_test_types
INSERT INTO lab_test_types (test_type_id, code, name, unit, ref_low, ref_high, sample_type) VALUES
 ('50000000-0000-0000-0000-000000000001', 'FBS',         'Fasting Blood Sugar',    'mg/dL', 70,   100,  'Blood'),
 ('50000000-0000-0000-0000-000000000002', 'HBA1C',       'Glycated Haemoglobin',   '%',     4.0,  5.6,  'Blood'),
 ('50000000-0000-0000-0000-000000000003', 'HB',          'Haemoglobin',            'g/dL',  12.0, 17.0, 'Blood'),
 ('50000000-0000-0000-0000-000000000004', 'COVID-RTPCR', 'COVID-19 RT-PCR',        NULL,    NULL, NULL, 'Swab'),
 ('50000000-0000-0000-0000-000000000005', 'XRAY-CHEST',  'Chest X-Ray',            NULL,    NULL, NULL, 'Imaging');

-- 17. lab_orders
INSERT INTO lab_orders (lab_order_id, patient_id, encounter_id, test_type_id, ordered_by, hospital_id, priority, status, ordered_at) VALUES
 ('60000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Routine', 'Completed', now() - interval '7 days'),
 ('60000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Routine', 'Completed', now() - interval '7 days'),
 ('60000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000005', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Routine', 'Completed', now() - interval '7 days'),
 ('60000000-0000-0000-0000-000000000004', 'f0000000-0000-0000-0000-000000000001', NULL,                                   '50000000-0000-0000-0000-000000000003', 'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001', 'Urgent',  'Ordered',   now());

-- 18. lab_results
INSERT INTO lab_results (lab_order_id, patient_id, value_numeric, value_text, flag, remarks, entered_by, verified_by) VALUES
 ('60000000-0000-0000-0000-000000000001', 'f0000000-0000-0000-0000-000000000002', 162, NULL, 'High', 'Above target',          'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001'),
 ('60000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000002', 7.8, NULL, 'High', 'Poor glycaemic control', 'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001'),
 ('60000000-0000-0000-0000-000000000003', 'f0000000-0000-0000-0000-000000000002', NULL, 'No active lung lesion', 'Normal', NULL, 'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001');

-- 19. medical_documents (storage_path points into the private storage bucket; file uploaded later)
INSERT INTO medical_documents (patient_id, encounter_id, lab_order_id, doc_type, title, storage_path, mime_type, uploaded_by) VALUES
 ('f0000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-000000000003',
  'X-Ray', 'Chest X-Ray PA view', 'patients/f0000000-0000-0000-0000-000000000002/xray-chest-demo.jpg', 'image/jpeg', 'c0000000-0000-0000-0000-000000000004');

-- 20. consents
INSERT INTO consents (patient_id, granted_to_user, granted_to_hospital, purpose, scope, status, valid_from, expires_at) VALUES
 -- Rahul lets Demo City Hospital treat him for 1 year
 ('f0000000-0000-0000-0000-000000000002', NULL, 'a0000000-0000-0000-0000-000000000001', 'Treatment', ARRAY['ALL'], 'Granted', now() - interval '30 days', now() + interval '335 days'),
 -- Priya gives Dr. Mehta access to lab data only, for 30 days
 ('f0000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-000000000002', NULL, 'Treatment', ARRAY['LAB'], 'Granted', now(), now() + interval '30 days'),
 -- Expired research consent (should NOT grant access)
 ('f0000000-0000-0000-0000-000000000002', 'c0000000-0000-0000-0000-000000000003', NULL, 'Research', ARRAY['LAB'], 'Granted', now() - interval '60 days', now() - interval '1 day');

-- =====================================================================
-- Bulk demo data so dashboards have something to show (deterministic)
-- =====================================================================
SELECT setseed(0.42);

-- ~45 more fictional patients
INSERT INTO patients (full_name, date_of_birth, gender, blood_group, phone, city, state, registered_at_hospital)
SELECT
  CASE WHEN g.male
       THEN (ARRAY['Aarav','Vivaan','Aditya','Ishaan','Sai','Kabir','Rohan','Arjun','Farhan','Tenzin','Joseph','Suresh','Vikram','Harsh','Omkar'])[1 + floor(random()*15)::int]
       ELSE (ARRAY['Diya','Saanvi','Anika','Aadhya','Myra','Ira','Kiara','Meera','Nisha','Pooja','Zoya','Harleen','Maria','Lakshmi','Gauri'])[1 + floor(random()*15)::int]
  END || ' ' ||
  (ARRAY['Patil','Kulkarni','Deshpande','Joshi','Shinde','Pawar','Nair','Reddy','Gupta','Singh','Khan','Das','Menon','Chavan','Jadhav','Kapoor','Fernandes','Shaikh'])[1 + floor(random()*18)::int],
  (CURRENT_DATE - (365.25 * (3 + random()*82))::int),
  CASE WHEN g.male THEN 'Male' ELSE 'Female' END,
  (ARRAY['A+','A-','B+','B-','AB+','AB-','O+','O-','O+','B+'])[1 + floor(random()*10)::int],
  '98' || lpad((floor(random()*100000000))::int::text, 8, '0'),
  (ARRAY['Pune','Pune','Pune','Mumbai','Mumbai','Nashik','Satara'])[1 + floor(random()*7)::int],
  'Maharashtra',
  CASE WHEN random() < 0.75 THEN 'a0000000-0000-0000-0000-000000000001'::uuid
       ELSE 'a0000000-0000-0000-0000-000000000002'::uuid END
FROM generate_series(1, 45) i
CROSS JOIN LATERAL (SELECT (random() + i*0) < 0.5 AS male) g;

-- Treatment consent to the registering hospital for ~80% of them (the rest show as "locked")
INSERT INTO consents (patient_id, granted_to_hospital, purpose, scope, status, valid_from, expires_at)
SELECT patient_id, registered_at_hospital, 'Treatment', ARRAY['ALL'], 'Granted',
       now() - interval '100 days', now() + interval '265 days'
FROM patients
WHERE patient_id::text NOT LIKE 'f0000000%' AND random() < 0.8;

-- 1 to 3 visits each over the last 90 days
INSERT INTO encounters (patient_id, doctor_id, hospital_id, encounter_type, chief_complaint,
                        temperature_c, pulse_bpm, bp_systolic, bp_diastolic, spo2_percent, weight_kg, height_cm,
                        started_at, ended_at)
SELECT p.patient_id,
       (ARRAY['d0000000-0000-0000-0000-000000000001'::uuid, 'd0000000-0000-0000-0000-000000000002'::uuid])[1 + floor(random()*2)::int],
       'a0000000-0000-0000-0000-000000000001',
       (ARRAY['OPD','OPD','OPD','OPD','IPD','Emergency','Teleconsult'])[1 + floor(random()*7)::int],
       (ARRAY['Fever','Cough and cold','Chest discomfort','Headache','Fatigue','Follow-up','Joint pain','Breathlessness','Stomach ache'])[1 + floor(random()*9)::int],
       round((36.4 + random()*2.2)::numeric, 1), (60 + random()*50)::int,
       (105 + random()*55)::int, (65 + random()*30)::int, (92 + random()*8)::int,
       round((40 + random()*50)::numeric, 1), round((145 + random()*40)::numeric, 1),
       t.at, t.at + interval '25 minutes'
FROM patients p
CROSS JOIN LATERAL generate_series(1, 1 + abs(hashtext(p.patient_id::text)) % 3) n
CROSS JOIN LATERAL (SELECT now() - ((random() + n*0) * 90 || ' days')::interval AS at) t
WHERE p.patient_id::text NOT LIKE 'f0000000%';

-- One diagnosis per generated visit (common conditions weighted by repetition)
INSERT INTO diagnoses (encounter_id, patient_id, doctor_id, icd10_code, description, diagnosis_type, diagnosed_at)
SELECT e.encounter_id, e.patient_id, e.doctor_id, d.code, d.descr, 'Confirmed', e.started_at
FROM encounters e
CROSS JOIN LATERAL (
  SELECT code, descr FROM (VALUES
    ('J06.9','Acute upper respiratory infection'), ('J06.9','Acute upper respiratory infection'), ('J06.9','Acute upper respiratory infection'),
    ('I10','Essential hypertension'), ('I10','Essential hypertension'), ('I10','Essential hypertension'),
    ('E11.9','Type 2 diabetes mellitus'), ('E11.9','Type 2 diabetes mellitus'),
    ('A09','Gastroenteritis'), ('A09','Gastroenteritis'),
    ('D64.9','Anaemia'), ('D64.9','Anaemia'),
    ('E78.5','Hyperlipidaemia'), ('M54.5','Low back pain'), ('J45.9','Asthma'),
    ('A90','Dengue fever'), ('K21.9','Gastro-oesophageal reflux disease')
  ) v(code, descr)
  ORDER BY random() + 0 * hashtext(e.encounter_id::text) LIMIT 1) d
WHERE e.encounter_id::text NOT LIKE '20000000%';

-- Completed lab tests (with results) for ~65% of generated visits
WITH o AS (
  INSERT INTO lab_orders (patient_id, encounter_id, test_type_id, ordered_by, hospital_id, priority, status, ordered_at)
  SELECT e.patient_id, e.encounter_id, t.test_type_id, e.doctor_id, e.hospital_id, 'Routine', 'Completed', e.started_at
  FROM encounters e
  CROSS JOIN LATERAL (SELECT test_type_id FROM lab_test_types WHERE code IN ('FBS','HBA1C','HB')
                      ORDER BY random() + 0 * hashtext(e.encounter_id::text) LIMIT 1) t
  WHERE e.encounter_id::text NOT LIKE '20000000%' AND random() < 0.65
  RETURNING lab_order_id, patient_id, test_type_id, ordered_at)
INSERT INTO lab_results (lab_order_id, patient_id, value_numeric, flag, entered_by, verified_by, resulted_at)
SELECT o.lab_order_id, o.patient_id, v.val,
       CASE WHEN v.val < t.ref_low THEN 'Low' WHEN v.val > t.ref_high THEN 'High' ELSE 'Normal' END,
       'e0000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-000000000001',
       o.ordered_at + interval '6 hours'
FROM o
JOIN lab_test_types t USING (test_type_id)
CROSS JOIN LATERAL (SELECT round((t.ref_low + (random()*2.2 - 0.4 + 0*hashtext(o.lab_order_id::text))
                                  * (t.ref_high - t.ref_low))::numeric, 1) AS val) v;

-- Open lab work for the lab technician's worklist
INSERT INTO lab_orders (patient_id, test_type_id, ordered_by, hospital_id, priority, status, ordered_at)
SELECT p.patient_id,
       (SELECT test_type_id FROM lab_test_types WHERE code IN ('FBS','HBA1C','HB','COVID-RTPCR')
        ORDER BY random() + 0*hashtext(p.patient_id::text) LIMIT 1),
       'd0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000001',
       (ARRAY['Routine','Routine','Urgent','STAT'])[1 + floor(random()*4)::int],
       (ARRAY['Ordered','Ordered','Sample Collected','In Progress'])[1 + floor(random()*4)::int],
       now() - ((random()*20) || ' hours')::interval
FROM (SELECT patient_id FROM patients WHERE patient_id::text NOT LIKE 'f0000000%' ORDER BY patient_code LIMIT 7) p;

-- Today's and upcoming appointments (India time)
INSERT INTO appointments (patient_id, doctor_id, hospital_id, scheduled_at, status, reason)
SELECT p.patient_id,
       CASE WHEN p.rn % 2 = 0 THEN 'd0000000-0000-0000-0000-000000000001'::uuid ELSE 'd0000000-0000-0000-0000-000000000002'::uuid END,
       'a0000000-0000-0000-0000-000000000001',
       (date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata')
         + ((p.rn / 6) || ' days')::interval + interval '9 hours 30 minutes' + ((p.rn % 6) * 45 || ' minutes')::interval,
       'Scheduled',
       (ARRAY['Follow-up','BP review','Sugar review','Fever','Report discussion','General check-up'])[1 + p.rn % 6]
FROM (SELECT patient_id, row_number() OVER (ORDER BY patient_code) - 1 AS rn
      FROM patients WHERE patient_id::text NOT LIKE 'f0000000%' ORDER BY patient_code LIMIT 14) p;

-- 21. access_logs (hash chain is filled in by the trigger)
INSERT INTO access_logs (user_id, patient_id, action, resource, resource_id, success) VALUES
 ('c0000000-0000-0000-0000-000000000001', NULL, 'SEED', 'database', NULL, true),
 ('c0000000-0000-0000-0000-000000000002', 'f0000000-0000-0000-0000-000000000002', 'VIEW', 'encounters', '20000000-0000-0000-0000-000000000001', true);
