# Styleboss2

Premium fashion commerce platform rebuilt for Cloudflare.

## Stack
- React + Vite + TypeScript
- Cloudflare Workers + D1
- Cloudflare R2 for product media
- Gemini API through Worker secrets
- Payment provider integration after provider credentials are configured

## Cloudflare setup
1. D1 database name: `styleboss2`. Its ID is configured in `wrangler.toml`.
2. Apply migrations: `npx wrangler d1 migrations apply styleboss2 --remote`.
3. Create R2 bucket `styleboss2-media`.
4. Set Worker secrets `JWT_SECRET` and `ADMIN_SETUP_TOKEN`.
5. Deploy using `npm run deploy`.

## Initial administrator
POST `/api/admin/bootstrap` once with header `x-admin-setup-token` and JSON body containing email, name, and a password of at least 12 characters. The endpoint closes after the first administrator is created. Public registration can only create customer accounts.

No legacy customer/order/product data is imported. Migration `0002_demo_catalog.sql` seeds eight sample products for initial storefront testing.
