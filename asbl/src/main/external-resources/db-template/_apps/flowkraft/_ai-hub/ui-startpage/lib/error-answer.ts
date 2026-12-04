/**
 * The error shape the DataPallas API answers with, for the Agora's own routes: `{error, message}`, where `error` is
 * the status's name and `message` says what went wrong in words a person can act on.
 */
const STATUS_NAMES: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  409: 'Conflict',
  422: 'Unprocessable Entity',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
};

export function errorAnswer(status: number, message: string): Response {
  return Response.json({ error: STATUS_NAMES[status] ?? 'Error', message }, { status });
}

/** What a thrown value says, for a 500's message. */
export function messageOf(thrown: unknown): string {
  return thrown instanceof Error ? thrown.message : String(thrown);
}
