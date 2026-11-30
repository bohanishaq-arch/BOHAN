/** Erreur HTTP explicite, traduite par le gestionnaire d'erreurs. */
export class HttpError extends Error {
  constructor(status, message, details = undefined) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** Valide un corps avec un schéma zod ; lève une 400 lisible avec les erreurs par champ. */
export function parse(schema, data) {
  const result = schema.safeParse(data ?? {});
  if (!result.success) {
    const fields = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || 'general';
      if (!fields[key]) fields[key] = issue.message;
    }
    const first = result.error.issues[0]?.message || 'Données invalides.';
    throw new HttpError(400, first, fields);
  }
  return result.data;
}

export function requireUser(request) {
  if (!request.user) throw new HttpError(401, 'Connexion requise.');
  return request.user;
}

export function notFound(what = 'Élément introuvable.') {
  return new HttpError(404, what);
}

/** Gestionnaire d'erreurs commun à toutes les routes. */
export function errorHandler(error, request, reply) {
  if (error instanceof HttpError) {
    return reply.code(error.status).send({ error: error.message, fields: error.details });
  }
  if (error.code === '23505') {
    // Violation d'unicité PostgreSQL
    const detail = error.constraint || '';
    let message = 'Cet enregistrement existe déjà.';
    if (detail.includes('vin')) message = 'Ce VIN est déjà enregistré pour un autre véhicule.';
    else if (detail.includes('employee_no')) message = 'Ce numéro d\'employé existe déjà.';
    else if (detail.includes('username')) message = 'Ce nom d\'utilisateur existe déjà.';
    else if (detail.includes('customer_code')) message = 'Ce code client existe déjà.';
    return reply.code(409).send({ error: message });
  }
  if (error.code === '22P02' || error.code === '22007' || error.code === '22008') {
    return reply.code(400).send({ error: 'Valeur invalide.' });
  }
  if (error.statusCode && error.statusCode < 500) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  request.log.error(error);
  return reply.code(500).send({ error: 'Erreur interne du serveur. Réessayez ou contactez le support.' });
}
