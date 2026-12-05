# Keva Ayurveda

| | |
|---|---|
| Slug | keva-ayurveda |
| Site | https://www.kevaayurveda.com (API `api.kevaayurveda.com`, admin `admin.kevaayurveda.com`, MCP `mcp.kevaayurveda.com`) |
| Order numbers | KEVA-1001 |
| Catalogue profile | health (`CATALOG_PROFILE`; edit `CATALOG_PROFILE_JSON` to reshape) |
| Engine base | 6422b5b (remote `engine`; update with `git fetch engine && git merge engine/main`) |
| Storefront | `apps/storefront`: the existing clinic site (Next 16), deployed on Vercel |
| Year-1 hosting | Our Supabase + Render; migrate to the client's own accounts at handover |

## Day-one checklist
- [ ] Vercel project Root Directory set to `apps/storefront` (do this BEFORE pushing the monorepo)
- [ ] DNS for api/admin/mcp subdomains at the client's registrar
- [ ] Supabase project created (GitHub integration OFF); URL, publishable key, secret key, pooler DATABASE_URL in `.env`
- [ ] `pnpm install && scripts/bootstrap-db.sh <owner-email> <password>`
- [ ] Razorpay, Delhivery, Resend, Meta, WhatsApp accounts in Keva's name; medicine-category approval from Razorpay and the carrier
- [ ] Render blueprint created from this repo; secrets pasted from `.env`
- [ ] Admin logo (`apps/admin/public/brand-logo.svg`), MCP logo (`apps/mcp/assets`)
- [ ] Shop pages built in `apps/storefront` on `@store/storefront-kit`
- [ ] Seller details, GST rate for medicines, COD and shipping set in admin Settings
