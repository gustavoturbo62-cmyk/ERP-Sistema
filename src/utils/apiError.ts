export type ApiErrorSeverity = 'info' | 'warning' | 'error';

export interface StructuredApiError {
  ok: false;
  code: string;
  message: string;
  severity: ApiErrorSeverity;
  fieldErrors?: Record<string, string>;
  retryable: boolean;
}

/**
 * Normaliza cualquier respuesta de error del backend PHP/Node al contrato DESIGN.md §9.1
 * para mostrarla limpiamente en ToastContainer o SystemNoticeModal.
 */
export function parseApiError(
  payload: unknown,
  fallbackMessage = 'Ocurrió un error al comunicarse con el servidor.'
): StructuredApiError {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const rawMsg =
      (typeof obj.message === 'string' && obj.message.trim()) ||
      (typeof obj.error === 'string' && obj.error.trim()) ||
      fallbackMessage;
    const rawSeverity = obj.severity;
    const severity: ApiErrorSeverity =
      rawSeverity === 'info' || rawSeverity === 'warning' || rawSeverity === 'error'
        ? rawSeverity
        : 'error';
    const fieldErrors =
      obj.fieldErrors && typeof obj.fieldErrors === 'object'
        ? (obj.fieldErrors as Record<string, string>)
        : undefined;
    return {
      ok: false,
      code: typeof obj.code === 'string' && obj.code.trim() ? obj.code.trim() : 'API_ERROR',
      message: rawMsg,
      severity,
      fieldErrors,
      retryable: Boolean(obj.retryable),
    };
  }
  return {
    ok: false,
    code: 'NETWORK_ERROR',
    message: fallbackMessage,
    severity: 'error',
    retryable: true,
  };
}
