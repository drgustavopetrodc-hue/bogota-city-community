/** fetch con JSON que lanza un Error con el mensaje del servidor si algo falla. */
export async function panelFetch<T = unknown>(url: string, init?: { method: string; body?: unknown }): Promise<T> {
  const response = await fetch(url, {
    method: init?.method ?? "GET",
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  let data: { error?: string } = {};
  try {
    data = (await response.json()) as { error?: string };
  } catch {
    /* respuesta sin JSON */
  }
  if (!response.ok) throw new Error(data.error ?? "No se pudo completar la accion.");
  return data as T;
}

export const copFormat = new Intl.NumberFormat("es-CO");
export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
