-- BIT'mec — schéma PostgreSQL (version initiale, à valider avant la phase 0)
-- Montants : numeric(12,2). Quantités : numeric(10,3). Pas de float pour l'argent.

BEGIN;

-- ============================================================
-- Paramètres du garage et numérotation
-- ============================================================
CREATE TABLE garages (
  id                   integer PRIMARY KEY CHECK (id = 1),  -- une seule ligne
  name                 text NOT NULL,
  address_line         text,
  city                 text,
  province             text,
  postal_code          text,
  phone                text,
  email                text,
  logo_url             text,
  currency             char(3) NOT NULL DEFAULT 'CAD',
  tps_number           text,
  tvq_number           text,
  tps_rate             numeric(6,5) NOT NULL DEFAULT 0.05000,
  tvq_rate             numeric(6,5) NOT NULL DEFAULT 0.09975,
  opening_hours        jsonb NOT NULL DEFAULT '{}'::jsonb,
  slot_minutes         integer NOT NULL DEFAULT 30 CHECK (slot_minutes > 0),
  vehicles_per_slot    integer NOT NULL DEFAULT 2 CHECK (vehicles_per_slot > 0),
  online_booking_saturday boolean NOT NULL DEFAULT false,
  loyalty_enabled      boolean NOT NULL DEFAULT true,
  loyalty_rate_pct     numeric(5,2) NOT NULL DEFAULT 2.00,
  loyalty_code_ttl_min integer NOT NULL DEFAULT 5,
  queue_qr_refresh_sec integer NOT NULL DEFAULT 15,
  anomaly_thresholds   jsonb NOT NULL DEFAULT '{}'::jsonb,
  invoice_template     text NOT NULL DEFAULT 'standard',
  updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE document_sequences (
  doc_type     text PRIMARY KEY CHECK (doc_type IN ('BT', 'FA', 'ES', 'CLIENT')),
  prefix       text NOT NULL,
  pad_width    integer NOT NULL DEFAULT 4 CHECK (pad_width BETWEEN 1 AND 10),
  next_value   bigint NOT NULL DEFAULT 1 CHECK (next_value > 0)
);
INSERT INTO document_sequences (doc_type, prefix) VALUES
  ('BT', 'BT'), ('FA', 'FA'), ('ES', 'ES'), ('CLIENT', '');

CREATE TABLE payment_methods (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code        text NOT NULL UNIQUE,            -- debit, credit, cash, autre_*
  label       text NOT NULL,
  is_active   boolean NOT NULL DEFAULT true,
  sort_order  integer NOT NULL DEFAULT 0
);

-- ============================================================
-- Rôles, permissions, employés
-- ============================================================
CREATE TABLE roles (
  id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code  text NOT NULL UNIQUE,   -- owner, garage_manager, service_advisor, front_desk, parts_clerk, technician, cashier
  label text NOT NULL
);

CREATE TABLE permissions (
  code        text PRIMARY KEY,  -- ex. invoice.refund, punch.unlock, employee.manage
  description text NOT NULL
);

CREATE TABLE role_permissions (
  role_id         uuid NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_code)
);

CREATE TABLE employees (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_no  text NOT NULL UNIQUE,              -- ex. E001 (saisi au poste)
  full_name    text NOT NULL,
  position     text,
  username     text NOT NULL UNIQUE,
  role_id      uuid NOT NULL REFERENCES roles(id),
  pin_hash     text NOT NULL,                     -- argon2id ou bcrypt ; jamais en clair
  pin_changed_at timestamptz,
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Clients, comptes portail, véhicules
-- ============================================================
CREATE TABLE customers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code   text NOT NULL UNIQUE,           -- ex. GAGN00, généré
  kind            text NOT NULL DEFAULT 'person' CHECK (kind IN ('person', 'company')),
  gender          text CHECK (gender IN ('masculin', 'feminin', 'compagnie')),
  first_name      text,
  last_name       text,
  company_name    text,
  email           text,
  address_line    text,
  city            text,
  province        text,
  postal_code     text,
  language        text NOT NULL DEFAULT 'fr' CHECK (language IN ('fr', 'en')),
  notes           text,
  is_archived     boolean NOT NULL DEFAULT false,
  archived_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'company' AND company_name IS NOT NULL) OR
    (kind = 'person' AND first_name IS NOT NULL AND last_name IS NOT NULL)
  )
);
CREATE INDEX customers_name_idx ON customers (last_name, first_name);
CREATE INDEX customers_company_idx ON customers (company_name);

CREATE TABLE customer_phones (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  label        text NOT NULL DEFAULT 'mobile',
  number       text NOT NULL,                    -- normalisé en E.164
  is_primary   boolean NOT NULL DEFAULT false
);
CREATE INDEX customer_phones_number_idx ON customer_phones (number);
-- Les 4 derniers chiffres servent à la recherche rapide ; on les indexe par expression
CREATE INDEX customer_phones_last4_idx ON customer_phones (right(number, 4));

CREATE TABLE vehicles (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers(id),
  make         text NOT NULL,
  model        text NOT NULL,
  model_year   integer CHECK (model_year BETWEEN 1900 AND 2100),
  color        text,
  vin          char(17) UNIQUE,                 -- 17 caractères, validé côté application
  plate        text,
  mileage      integer CHECK (mileage >= 0),
  engine       text,
  fuel_type    text CHECK (fuel_type IN ('essence', 'diesel', 'hybride', 'electrique', 'autre')),
  is_archived  boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vehicles_customer_idx ON vehicles (customer_id);
CREATE INDEX vehicles_plate_idx ON vehicles (plate);

CREATE TABLE vehicle_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id  uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  storage_key text NOT NULL,
  uploaded_by uuid REFERENCES employees(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE customer_portal_accounts (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id    uuid NOT NULL UNIQUE REFERENCES customers(id),
  login_id       text NOT NULL UNIQUE,
  password_hash  text NOT NULL,
  last_login_at  timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Services offerts (forfaits) et rendez-vous
-- ============================================================
CREATE TABLE services (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL,
  category          text,
  default_minutes   integer NOT NULL DEFAULT 30 CHECK (default_minutes > 0),
  unit_price        numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  is_package        boolean NOT NULL DEFAULT false,   -- forfait (changement d'huile, freins...)
  is_offered_online boolean NOT NULL DEFAULT false,
  is_archived       boolean NOT NULL DEFAULT false
);

CREATE TABLE appointments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id      uuid NOT NULL REFERENCES customers(id),
  vehicle_id       uuid NOT NULL REFERENCES vehicles(id),
  service_id       uuid REFERENCES services(id),
  technician_id    uuid REFERENCES employees(id),
  starts_at        timestamptz NOT NULL,
  ends_at          timestamptz NOT NULL,
  status           text NOT NULL DEFAULT 'upcoming'
                     CHECK (status IN ('upcoming', 'confirmed', 'waiting', 'in_progress', 'completed', 'cancelled')),
  source           text NOT NULL DEFAULT 'staff' CHECK (source IN ('staff', 'portal')),
  notes            text,
  cancelled_reason text,
  created_by       uuid REFERENCES employees(id),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX appointments_starts_idx ON appointments (starts_at);
CREATE INDEX appointments_customer_idx ON appointments (customer_id);

-- ============================================================
-- File sans rendez-vous
-- ============================================================
CREATE TABLE walk_in_queue (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_number    integer NOT NULL,              -- numéro affiché (N°)
  customer_id     uuid REFERENCES customers(id),
  vehicle_id      uuid REFERENCES vehicles(id),
  service_id      uuid REFERENCES services(id),
  phone_e164      text NOT NULL,                 -- un téléphone = un seul véhicule actif
  arrived_at      timestamptz NOT NULL DEFAULT now(),  -- heure du scan du QR, pas la fin du formulaire
  status          text NOT NULL DEFAULT 'received'
                    CHECK (status IN ('received', 'diagnostic', 'waiting_parts', 'in_repair', 'ready', 'called', 'done', 'cancelled')),
  called_at       timestamptz,
  call_count      integer NOT NULL DEFAULT 0,
  queue_position  integer,
  work_order_id   uuid,                          -- rempli quand le véhicule passe à l'atelier
  queue_day       date NOT NULL DEFAULT current_date
);
CREATE UNIQUE INDEX walk_in_queue_number_day_uq ON walk_in_queue (queue_day, queue_number);
-- Un téléphone ne peut avoir qu'une seule inscription active par jour
CREATE UNIQUE INDEX walk_in_queue_active_phone_uq ON walk_in_queue (queue_day, phone_e164)
  WHERE status NOT IN ('done', 'cancelled');

-- ============================================================
-- Estimations
-- ============================================================
CREATE TABLE estimates (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number             text NOT NULL UNIQUE,        -- ES0001
  customer_id        uuid NOT NULL REFERENCES customers(id),
  vehicle_id         uuid NOT NULL REFERENCES vehicles(id),
  step               text NOT NULL DEFAULT 'preparation'
                       CHECK (step IN ('preparation', 'parts', 'labor', 'review', 'customer', 'finalize')),
  status             text NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'sent', 'approved', 'refused', 'converted', 'cancelled')),
  customer_request   text,
  symptoms           text,
  discount_amount    numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tps_rate           numeric(6,5) NOT NULL,       -- copié au moment de la création
  tvq_rate           numeric(6,5) NOT NULL,
  subtotal           numeric(12,2) NOT NULL DEFAULT 0,
  tps_amount         numeric(12,2) NOT NULL DEFAULT 0,
  tvq_amount         numeric(12,2) NOT NULL DEFAULT 0,
  total              numeric(12,2) NOT NULL DEFAULT 0,
  sent_at            timestamptz,
  responded_at       timestamptz,
  created_by         uuid REFERENCES employees(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE estimate_lines (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id   uuid NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
  line_type     text NOT NULL CHECK (line_type IN ('part', 'labor', 'package')),
  part_id       uuid,                              -- FK ajoutée après la table parts
  service_id    uuid REFERENCES services(id),
  description   text NOT NULL,
  quantity      numeric(10,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price    numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  labor_hours   numeric(6,2) CHECK (labor_hours >= 0),  -- saisi en h.mm : 1.30 = 1 h 30
  labor_rate    numeric(12,2),
  line_discount numeric(12,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
  line_total    numeric(12,2) NOT NULL DEFAULT 0,
  position      integer NOT NULL DEFAULT 0
);

-- ============================================================
-- Pièces, fournisseurs, stock
-- ============================================================
CREATE TABLE suppliers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL,
  contact_name  text,
  phone         text,
  email         text,
  is_archived   boolean NOT NULL DEFAULT false
);

CREATE TABLE parts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_number      text NOT NULL UNIQUE,
  barcode          text UNIQUE,
  description      text NOT NULL,
  category         text,
  supplier_id      uuid REFERENCES suppliers(id),
  purchase_price   numeric(12,2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  margin_pct       numeric(6,2) NOT NULL DEFAULT 0,
  sell_price       numeric(12,2) NOT NULL DEFAULT 0 CHECK (sell_price >= 0),
  qty_on_hand      numeric(10,3) NOT NULL DEFAULT 0,
  qty_reserved     numeric(10,3) NOT NULL DEFAULT 0 CHECK (qty_reserved >= 0),
  min_stock        numeric(10,3) NOT NULL DEFAULT 0,
  is_archived      boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE estimate_lines
  ADD CONSTRAINT estimate_lines_part_fk FOREIGN KEY (part_id) REFERENCES parts(id);

CREATE TABLE stock_movements (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_id       uuid NOT NULL REFERENCES parts(id),
  movement_type text NOT NULL CHECK (movement_type IN ('in', 'out', 'return', 'adjust', 'reserve', 'release')),
  quantity      numeric(10,3) NOT NULL,          -- signé selon le type
  unit_cost     numeric(12,2),
  reference_type text,                           -- 'work_order', 'invoice', 'supplier_receipt', 'manual'
  reference_id   uuid,
  reason        text,
  created_by    uuid REFERENCES employees(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_part_idx ON stock_movements (part_id, created_at);

-- ============================================================
-- Bons de travail
-- ============================================================
CREATE TABLE work_orders (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number                text NOT NULL UNIQUE,           -- BT0001
  customer_id           uuid NOT NULL REFERENCES customers(id),
  vehicle_id            uuid NOT NULL REFERENCES vehicles(id),
  estimate_id           uuid UNIQUE REFERENCES estimates(id),
  status                text NOT NULL DEFAULT 'open'
                          CHECK (status IN ('open', 'diagnosis', 'waiting_parts', 'in_repair',
                                            'quality_control', 'ready', 'invoiced', 'closed')),
  sr_code               text GENERATED ALWAYS AS (
                          CASE status
                            WHEN 'open' THEN 'OU' WHEN 'diagnosis' THEN 'DG' WHEN 'waiting_parts' THEN 'AP'
                            WHEN 'in_repair' THEN 'EC' WHEN 'quality_control' THEN 'CQ' WHEN 'ready' THEN 'PR'
                            ELSE NULL END) STORED,
  mileage_in            integer CHECK (mileage_in >= 0),
  complaint             text,
  symptoms              text,
  diagnosis             text,
  authorized_work       text,
  lead_technician_id    uuid REFERENCES employees(id),
  estimated_ready_at    timestamptz,
  recommendations       text,
  warranty_text         text,
  next_service_date     date,
  next_service_km       integer,
  internal_notes        text,
  customer_notes        text,
  discount_amount       numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tps_rate              numeric(6,5) NOT NULL,
  tvq_rate              numeric(6,5) NOT NULL,
  locked_at             timestamptz,                    -- verrouillé après « Travail terminé »
  opened_by             uuid REFERENCES employees(id),
  opened_at             timestamptz NOT NULL DEFAULT now(),
  closed_at             timestamptz,
  updated_at            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX work_orders_status_idx ON work_orders (status);
CREATE INDEX work_orders_customer_idx ON work_orders (customer_id);

ALTER TABLE walk_in_queue
  ADD CONSTRAINT walk_in_queue_work_order_fk FOREIGN KEY (work_order_id) REFERENCES work_orders(id);

CREATE TABLE work_order_status_history (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id  uuid NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  from_status    text,
  to_status      text NOT NULL,
  changed_by     uuid REFERENCES employees(id),
  changed_at     timestamptz NOT NULL DEFAULT now(),
  notified       boolean NOT NULL DEFAULT false
);

CREATE TABLE work_order_lines (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  work_order_id     uuid NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
  line_type         text NOT NULL CHECK (line_type IN ('part', 'labor', 'package')),
  source            text NOT NULL DEFAULT 'estimate' CHECK (source IN ('estimate', 'supplementary')),
  approval_status   text NOT NULL DEFAULT 'approved'
                      CHECK (approval_status IN ('pending', 'approved', 'refused')),
  approved_at       timestamptz,
  part_id           uuid REFERENCES parts(id),
  service_id        uuid REFERENCES services(id),
  description       text NOT NULL,
  quantity          numeric(10,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),  -- disques de frein : 2
  unit_price        numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  labor_hours       numeric(6,2) CHECK (labor_hours >= 0),
  labor_rate        numeric(12,2),
  line_discount     numeric(12,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
  line_total        numeric(12,2) NOT NULL DEFAULT 0,
  part_status       text CHECK (part_status IN ('needed', 'ordered', 'reserved', 'received', 'installed')),
  position          integer NOT NULL DEFAULT 0
);
CREATE INDEX work_order_lines_wo_idx ON work_order_lines (work_order_id);

-- ============================================================
-- Poinçons (temps des techniciens)
-- ============================================================
CREATE TABLE time_punches (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id     uuid NOT NULL REFERENCES employees(id),
  work_order_id   uuid NOT NULL REFERENCES work_orders(id),
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz,
  state           text NOT NULL DEFAULT 'running' CHECK (state IN ('running', 'paused', 'stopped')),
  is_locked       boolean NOT NULL DEFAULT false,
  locked_at       timestamptz,
  note            text,
  correction_of   uuid REFERENCES time_punches(id),   -- lien vers la version corrigée
  corrected_by    uuid REFERENCES employees(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);
-- Un seul poinçon ouvert (en cours ou en pause) par employé
CREATE UNIQUE INDEX time_punches_one_open_per_employee_uq ON time_punches (employee_id)
  WHERE state IN ('running', 'paused');
CREATE INDEX time_punches_wo_idx ON time_punches (work_order_id);
CREATE INDEX time_punches_emp_started_idx ON time_punches (employee_id, started_at);

CREATE TABLE punch_breaks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  punch_id    uuid NOT NULL REFERENCES time_punches(id) ON DELETE CASCADE,
  paused_at   timestamptz NOT NULL,
  resumed_at  timestamptz,
  CHECK (resumed_at IS NULL OR resumed_at >= paused_at)
);

-- ============================================================
-- Facturation, paiements, remboursements
-- ============================================================
CREATE TABLE invoices (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number          text UNIQUE,                    -- FA0001 ; NULL tant que brouillon
  work_order_id   uuid REFERENCES work_orders(id),  -- NULL pour une vente rapide
  customer_id     uuid NOT NULL REFERENCES customers(id),
  vehicle_id      uuid REFERENCES vehicles(id),
  status          text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'unpaid', 'partial', 'paid', 'refunded', 'cancelled')),
  discount_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  loyalty_discount numeric(12,2) NOT NULL DEFAULT 0 CHECK (loyalty_discount >= 0),
  tps_rate        numeric(6,5) NOT NULL,
  tvq_rate        numeric(6,5) NOT NULL,
  subtotal        numeric(12,2) NOT NULL DEFAULT 0,
  tps_amount      numeric(12,2) NOT NULL DEFAULT 0,
  tvq_amount      numeric(12,2) NOT NULL DEFAULT 0,
  total           numeric(12,2) NOT NULL DEFAULT 0,
  amount_paid     numeric(12,2) NOT NULL DEFAULT 0,
  balance_due     numeric(12,2) NOT NULL DEFAULT 0,
  issued_at       timestamptz,
  paid_at         timestamptz,
  created_by      uuid REFERENCES employees(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'draft' OR number IS NOT NULL)
);
CREATE UNIQUE INDEX invoices_one_per_work_order_uq ON invoices (work_order_id)
  WHERE status NOT IN ('cancelled') AND work_order_id IS NOT NULL;
CREATE INDEX invoices_customer_idx ON invoices (customer_id);

CREATE TABLE invoice_lines (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id       uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  line_type        text NOT NULL CHECK (line_type IN ('part', 'labor', 'package')),
  part_id          uuid REFERENCES parts(id),
  service_id       uuid REFERENCES services(id),
  description      text NOT NULL,
  quantity         numeric(10,3) NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price       numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_price >= 0),
  line_discount    numeric(12,2) NOT NULL DEFAULT 0 CHECK (line_discount >= 0),
  line_total       numeric(12,2) NOT NULL DEFAULT 0,
  position         integer NOT NULL DEFAULT 0
);

CREATE TABLE payments (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id        uuid NOT NULL REFERENCES invoices(id),
  payment_method_id uuid NOT NULL REFERENCES payment_methods(id),
  amount            numeric(12,2) NOT NULL CHECK (amount > 0),
  reference         text,
  cashier_id        uuid NOT NULL REFERENCES employees(id),
  received_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);

CREATE TABLE refunds (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id        uuid NOT NULL REFERENCES invoices(id),
  payment_id        uuid REFERENCES payments(id),
  amount            numeric(12,2) NOT NULL CHECK (amount > 0),
  reason            text NOT NULL,
  authorized_by     uuid NOT NULL REFERENCES employees(id),  -- permission invoice.refund
  created_by        uuid NOT NULL REFERENCES employees(id),
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Fidélité
-- ============================================================
CREATE TABLE loyalty_accounts (
  customer_id       uuid PRIMARY KEY REFERENCES customers(id),
  points_balance    numeric(12,2) NOT NULL DEFAULT 0 CHECK (points_balance >= 0),
  lifetime_spend    numeric(12,2) NOT NULL DEFAULT 0,
  level             text NOT NULL DEFAULT 'silver' CHECK (level IN ('silver', 'gold', 'platinum', 'black')),
  discount_code     text,                          -- 6 chiffres
  discount_code_expires_at timestamptz,
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE loyalty_transactions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid NOT NULL REFERENCES customers(id),
  points        numeric(12,2) NOT NULL,          -- négatif pour une reprise (remboursement, utilisation)
  reason        text NOT NULL CHECK (reason IN ('earned', 'redeemed', 'reversed', 'manual')),
  invoice_id    uuid REFERENCES invoices(id),
  created_by    uuid REFERENCES employees(id),
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Notifications (courriel, SMS, portail)
-- ============================================================
CREATE TABLE notifications (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers(id),
  channel      text NOT NULL CHECK (channel IN ('email', 'sms', 'portal')),
  kind         text NOT NULL,                   -- 'wo_status', 'estimate_sent', 'invoice_ready', 'appointment', 'queue_called'
  payload      jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       text NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'sent', 'failed', 'not_configured')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  sent_at      timestamptz
);

-- ============================================================
-- Téléphonie (phase 12, dépend du fournisseur)
-- ============================================================
CREATE TABLE phone_lines (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  label      text NOT NULL,                     -- LINE 1, LINE 2, LINE 3
  number     text NOT NULL UNIQUE,
  is_active  boolean NOT NULL DEFAULT true
);

CREATE TABLE phone_calls (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  line_id         uuid REFERENCES phone_lines(id),
  direction       text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  from_number     text,
  to_number       text,
  customer_id     uuid REFERENCES customers(id),
  employee_id     uuid REFERENCES employees(id),
  status          text NOT NULL CHECK (status IN ('ringing', 'answered', 'on_hold', 'transferred', 'ended', 'missed', 'rejected')),
  started_at      timestamptz NOT NULL DEFAULT now(),
  answered_at     timestamptz,
  ended_at        timestamptz,
  provider_call_id text UNIQUE
);

CREATE TABLE voicemails (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  call_id       uuid NOT NULL REFERENCES phone_calls(id),
  storage_key   text NOT NULL,
  transcript    text,
  is_read       boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Journal d'audit (ajout seul) et sauvegardes
-- ============================================================
CREATE TABLE audit_logs (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id   uuid REFERENCES employees(id),
  action        text NOT NULL,                 -- 'punch.correct', 'punch.unlock', 'invoice.refund', ...
  entity_type   text NOT NULL,
  entity_id     uuid,
  before_data   jsonb,
  after_data    jsonb,
  reason        text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_entity_idx ON audit_logs (entity_type, entity_id);
CREATE INDEX audit_logs_employee_idx ON audit_logs (employee_id, created_at);
-- Interdit la modification et la suppression du journal
CREATE RULE audit_logs_no_update AS ON UPDATE TO audit_logs DO INSTEAD NOTHING;
CREATE RULE audit_logs_no_delete AS ON DELETE TO audit_logs DO INSTEAD NOTHING;

CREATE TABLE backups (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_key  text NOT NULL,
  size_bytes   bigint,
  status       text NOT NULL CHECK (status IN ('running', 'ok', 'failed')),
  created_by   uuid REFERENCES employees(id),
  created_at   timestamptz NOT NULL DEFAULT now()
);

COMMIT;
