export interface ApiResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export async function callPintuApi<T = unknown>(
  action: string,
  payload: Record<string, unknown> = {},
  token?: string | null,
  forceLocal = false,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Pintu-Client': 'web',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch('/api/gas', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    body: JSON.stringify({ action, payload, forceLocal }),
  });

  const json = (await response.json()) as ApiResponse<T>;
  if (!response.ok || !json.ok) {
    throw new Error(json.error || `Gagal memproses aksi ${action}`);
  }
  return json.data as T;
}

export async function testGasEndpoint(gasWebAppUrl: string): Promise<ApiResponse> {
  const res = await fetch('/api/gas/test', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'X-Pintu-Client': 'web' },
    body: JSON.stringify({ gasWebAppUrl }),
  });
  return (await res.json()) as ApiResponse;
}

export async function fetchGasScriptBundle(): Promise<Array<{ name: string; content: string }>> {
  const res = await fetch('/api/gas-bundle', {
    credentials: 'same-origin',
    headers: { 'X-Pintu-Client': 'web' },
  });
  const json = (await res.json()) as { ok: boolean; files?: Array<{ name: string; content: string }> };
  return json.files || [];
}
