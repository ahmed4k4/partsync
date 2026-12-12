// Vercel entry point: routes /api/* to the existing handlers in server/api.
// Deployment glue only. No application logic lives here.
import signup from '../server/api/auth/signup.js';
import login from '../server/api/auth/login.js';
import authHealth from '../server/api/auth/health.js';
import ai from '../server/api/ai/[...path].js';

const ROUTES = {
  '/api/auth/signup': signup,
  '/api/auth/login': login,
  '/api/auth/health': authHealth,
  '/api/health': authHealth,
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const rewritten = url.searchParams.get('p');
    const path = rewritten ? `/api/${rewritten}` : url.pathname;
    const handler = ROUTES[path];
    if (handler) return handler.fetch(request);
    if (path === '/api/ai' || path.startsWith('/api/ai/')) {
      const inner = new URL(request.url);
      inner.searchParams.delete('p');
      inner.searchParams.set('path', path.slice('/api/ai'.length));
      return ai.fetch(new Request(inner.toString(), request));
    }
    return Response.json({ error: 'Not found.' }, { status: 404 });
  },
};
