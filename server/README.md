# UAAT API

Run `npm run dev:api` after installing dependencies. Set `GOOGLE_AI_API_KEY` only in the server environment (never in a VITE_ variable or committed file). Optional: `GOOGLE_AI_MODEL`.

Endpoints:
- GET /api/health
- POST /api/plan { url, goal? }
- POST /api/run-web-checks { url, approved: true }

The web runner performs one read-only GET request and basic response/title/viewport checks. It is not a full browser automation engine. Deploy behind HTTPS and add authentication, rate limiting, DNS/IP resolution checks, audit logging and tenant isolation before public multi-user deployment.