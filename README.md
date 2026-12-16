Run: `npm install && npm run dev`, then open http://localhost:8787
Review listings (change ADMIN_KEY in .dev.vars):
  curl -H "x-admin-key: change-me" localhost:8787/api/admin/pending
  curl -H "x-admin-key: change-me" -d '{"id":"ID","approve":true}' localhost:8787/api/admin/review
Deploy: create the KV namespace (see wrangler.jsonc), then `npx wrangler secret put ADMIN_KEY` and `npm run deploy`.
