-- Sessions employé, verrouillage après échecs de NIP, rôles/permissions et ligne de paramètres.
BEGIN;

ALTER TABLE employees
  ADD COLUMN failed_pin_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN locked_until timestamptz;

CREATE TABLE employee_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id   uuid NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  token_hash    text NOT NULL UNIQUE,            -- sha256 du jeton ; le jeton brut n'est jamais stocké
  created_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX employee_sessions_employee_idx ON employee_sessions (employee_id);

INSERT INTO garages (id, name) VALUES (1, 'Mon garage') ON CONFLICT (id) DO NOTHING;

INSERT INTO roles (code, label) VALUES
  ('owner', 'Propriétaire'),
  ('garage_manager', 'Chef d''atelier'),
  ('service_advisor', 'Aviseur'),
  ('front_desk', 'Comptoir'),
  ('parts_clerk', 'Pièces'),
  ('technician', 'Technicien'),
  ('cashier', 'Caisse')
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (code, description) VALUES
  ('settings.manage',   'Modifier les paramètres du garage'),
  ('employee.manage',   'Gérer les employés et leurs NIP'),
  ('customer.manage',   'Créer et modifier les clients et véhicules'),
  ('customer.archive',  'Archiver un client'),
  ('appointment.manage','Gérer les rendez-vous'),
  ('estimate.manage',   'Gérer les estimations'),
  ('work_order.manage', 'Gérer les bons de travail'),
  ('punch.correct',     'Corriger les poinçons'),
  ('punch.unlock',      'Déverrouiller un travail terminé'),
  ('part.manage',       'Gérer les pièces et le stock'),
  ('invoice.manage',    'Créer et encaisser les factures'),
  ('invoice.refund',    'Autoriser un remboursement'),
  ('audit.view',        'Consulter le journal d''audit');

-- owner : tout
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code FROM roles r CROSS JOIN permissions p WHERE r.code = 'owner'
ON CONFLICT DO NOTHING;

-- chef d'atelier : tout sauf la gestion des employés
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code FROM roles r CROSS JOIN permissions p
WHERE r.code = 'garage_manager' AND p.code <> 'employee.manage'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, x.code FROM roles r JOIN (VALUES
  ('service_advisor', 'customer.manage'), ('service_advisor', 'appointment.manage'),
  ('service_advisor', 'estimate.manage'), ('service_advisor', 'work_order.manage'),
  ('front_desk', 'customer.manage'), ('front_desk', 'appointment.manage'),
  ('parts_clerk', 'part.manage'),
  ('cashier', 'invoice.manage'), ('cashier', 'customer.manage')
) AS x(role_code, code) ON r.code = x.role_code
ON CONFLICT DO NOTHING;

COMMIT;
