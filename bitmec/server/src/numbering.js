/**
 * Prochain numéro de document (BT0001, FA0001, ES0001).
 * À appeler dans une transaction : la ligne de document_sequences est verrouillée par UPDATE.
 */
export async function nextDocumentNumber(client, docType) {
  const { rows } = await client.query(
    `UPDATE document_sequences SET next_value = next_value + 1
     WHERE doc_type = $1
     RETURNING prefix, pad_width, next_value - 1 AS current`,
    [docType],
  );
  if (rows.length === 0) throw new Error(`Type de document inconnu : ${docType}`);
  const { prefix, pad_width: pad, current } = rows[0];
  return `${prefix}${String(current).padStart(pad, '0')}`;
}

/** Lettres de base d'un code client : nom en majuscules sans accents, 4 lettres (complétées par X). */
export function codeBase(name) {
  const letters = String(name || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z]/g, '');
  return (letters + 'XXXX').slice(0, 4);
}

/** Code client unique, ex. GAGN00, GAGN01. */
export async function nextCustomerCode(client, name) {
  const base = codeBase(name);
  for (let n = 0; n < 100; n++) {
    const code = `${base}${String(n).padStart(2, '0')}`;
    const { rowCount } = await client.query('SELECT 1 FROM customers WHERE customer_code = $1', [code]);
    if (rowCount === 0) return code;
  }
  throw new Error('Aucun code client disponible pour ce nom.');
}
