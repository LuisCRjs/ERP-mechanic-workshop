import axios from 'axios'

/** Cliente HTTP único. Mismo origen: Vite (dev) o Caddy (prod) enrutan /api a Hono. */
export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
})
