export const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;
export const token = () => localStorage.getItem("token");
export async function api(path: string, method = "GET", body?: unknown) {
  const res = await fetch(`/api${path}`, { method, headers: { "content-type": "application/json", ...(token() && { authorization: `Bearer ${token()}` }) }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !path.startsWith("/auth")) location.href = "/login";
  if (!res.ok) throw new Error(data.message ?? "Can't reach the server. Try again.");
  return data;
}
