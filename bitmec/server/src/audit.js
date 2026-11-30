/** Ajoute une entrée au journal d'audit (table en ajout seul). */
export async function writeAudit(client, { employeeId, action, entityType, entityId = null, before = null, after = null, reason = null }) {
  await client.query(
    `INSERT INTO audit_logs (employee_id, action, entity_type, entity_id, before_data, after_data, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [employeeId, action, entityType, entityId, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null, reason],
  );
}
