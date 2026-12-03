# STYLEBOSS2

Cloudflare Workers + D1 기반 패션 커머스 및 AI 운영 플랫폼.

## Stack
- React + Vite + TypeScript
- Cloudflare Workers + D1
- Gemini API (Worker variables)
- Public fashion images from IMAGE HUB
- Admin session: D1 sessions + HttpOnly cookie

## Cloudflare
- D1 database: `styleboss2`
- Deploy: GitHub main branch → Cloudflare Workers
- Required Worker variables:
  - `GEMINI_API_KEY`
  - `GEMINI_MODEL` (recommended: `gemini-3.8-flash`)

STYLEBOSS2 does not require `JWT_SECRET` or `ADMIN_SETUP_TOKEN` for the current session-based login flow.

## Database migrations
Apply the existing migrations already used by this database. New Milo functionality adds:
- `migrations/0004_milo_agent.sql`

Apply that SQL to the remote `styleboss2` D1 database before opening Admin → Milo Agent. It creates conversation memory, message history, task audit records, and customer inquiry reply fields.

## Image Hub
The admin image picker uses the public fashion image collection and displays 15 thumbnails per page. The first selected product image becomes the main image; remaining selections become gallery images. Product detail-page sections can select and reorder the same public images.

## Milo
Milo is available only to authenticated administrators. It can answer operational questions and propose product, inventory, order-status, recommendation, and customer-inquiry actions. Changes are never executed automatically: an administrator must approve each proposed action.

## Payments
No live card-payment processing is enabled by this build. Order and sales records are managed independently of a real payment gateway.
