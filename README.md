# Styleboss2

Premium fashion commerce platform rebuilt for Cloudflare.

## Stack
- React + Vite + TypeScript
- Cloudflare Workers + D1
- Cloudflare R2 for product media (binding configured separately)
- Gemini API through Worker secrets
- Payment provider integration through verified server-side checkout/webhooks

## Local development
```bash
npm install
npm run dev
```

## Cloudflare setup
1. Create a D1 database and update `database_id` in `wrangler.toml`.
2. Run `npx wrangler d1 migrations apply styleboss2 --remote`.
3. Configure Worker secrets: `JWT_SECRET`, `GEMINI_API_KEY`; configure payment secrets only after selecting a PG provider.
4. Create an R2 bucket named `styleboss2-media` and bind it as `MEDIA`.
5. Deploy with `npm run deploy`.

No legacy customer, order, or product data is imported. Seed products are demonstration catalog entries only.
