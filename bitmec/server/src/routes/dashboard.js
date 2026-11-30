import { authenticate } from '../auth.js';

/**
 * Tableau de bord : chaque chiffre vient directement de la base.
 * Les modules non encore construits (bons de travail, factures, poinçons)
 * renvoient leur vrai compte, qui vaut 0 tant qu'aucune donnée n'existe.
 */
export default async function dashboardRoutes(app, { pool }) {
  app.get('/api/dashboard', { preHandler: authenticate(pool) }, async () => {
    const [customers, vehicles, workOrders, invoices, punches, appointments] = await Promise.all([
      pool.query('SELECT count(*)::int AS n FROM customers WHERE NOT is_archived'),
      pool.query('SELECT count(*)::int AS n FROM vehicles WHERE NOT is_archived'),
      pool.query(`SELECT
          count(*) FILTER (WHERE status NOT IN ('closed', 'invoiced'))::int AS open_count,
          count(*) FILTER (WHERE status = 'waiting_parts')::int AS waiting_parts,
          count(*) FILTER (WHERE status = 'in_repair')::int AS in_repair,
          count(*) FILTER (WHERE status = 'ready')::int AS ready_for_pickup,
          count(*) FILTER (WHERE status = 'ready' AND NOT EXISTS (
            SELECT 1 FROM invoices i WHERE i.work_order_id = work_orders.id AND i.status <> 'cancelled'))::int AS ready_not_invoiced
        FROM work_orders`),
      pool.query(`SELECT
          COALESCE(sum(balance_due) FILTER (WHERE status IN ('unpaid', 'partial')), 0)::numeric(12,2) AS outstanding,
          count(*) FILTER (WHERE status IN ('unpaid', 'partial'))::int AS unpaid_count
        FROM invoices`),
      pool.query(`SELECT count(*) FILTER (WHERE state IN ('running', 'paused'))::int AS active_punches FROM time_punches`),
      pool.query(`SELECT count(*) FILTER (WHERE starts_at::date = current_date AND status NOT IN ('cancelled'))::int AS today
                  FROM appointments`),
    ]);
    return {
      counts: {
        customers: customers.rows[0].n,
        vehicles: vehicles.rows[0].n,
        open_work_orders: workOrders.rows[0].open_count,
        waiting_parts: workOrders.rows[0].waiting_parts,
        in_repair: workOrders.rows[0].in_repair,
        ready_for_pickup: workOrders.rows[0].ready_for_pickup,
        ready_not_invoiced: workOrders.rows[0].ready_not_invoiced,
        unpaid_invoices: invoices.rows[0].unpaid_count,
        outstanding_balance: Number(invoices.rows[0].outstanding),
        active_punches: punches.rows[0].active_punches,
        appointments_today: appointments.rows[0].today,
      },
    };
  });
}
