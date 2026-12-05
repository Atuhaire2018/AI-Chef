// Base URL of the backend. Empty = same origin (Express serves the app).
// On a static host such as Vercel, set VITE_API_URL at build time to the
// backend's address, e.g. https://ai-chef-api.onrender.com
const BASE = ((import.meta as any).env?.VITE_API_URL || "").replace(/\/+$/, "");

export const apiUrl = (path: string): string => `${BASE}${path}`;
