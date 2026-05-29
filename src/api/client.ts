const BASE = '/api';

let authToken: string | null = localStorage.getItem('grocy_token');

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function authHeaders(): Record<string, string> {
  return authToken ? { 'Authorization': `Bearer ${authToken}` } : {};
}

export async function grocyGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}/grocy/${path}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Grocy GET ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function grocyPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}/grocy/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Grocy POST ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function grocyPut<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}/grocy/${path}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Grocy PUT ${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
}

export async function grocyDelete(path: string): Promise<void> {
  const res = await fetch(`${BASE}/grocy/${path}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Grocy DELETE ${path} failed: ${res.status}`);
}

export async function chatGetSessions(): Promise<ChatSession[]> {
  const res = await fetch(`${BASE}/chat/sessions`, { headers: authHeaders() });
  if (!res.ok) throw new Error('Failed to fetch chat sessions');
  return res.json() as Promise<ChatSession[]>;
}

export async function chatCreateSession(): Promise<ChatSession> {
  const res = await fetch(`${BASE}/chat/sessions`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to create chat session');
  return res.json() as Promise<ChatSession>;
}

export async function chatGetMessages(sessionId: number): Promise<ChatMessage[]> {
  const res = await fetch(`${BASE}/chat/sessions/${sessionId}/messages`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to fetch messages');
  return res.json() as Promise<ChatMessage[]>;
}

export async function chatDeleteSession(sessionId: number): Promise<void> {
  const res = await fetch(`${BASE}/chat/sessions/${sessionId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error('Failed to delete session');
}

export interface ChatSession {
  id: number;
  created_at: string;
  updated_at: string;
  message_count: number;
  last_message_at: string | null;
}

export interface ChatMessage {
  id: number;
  session_id: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}
