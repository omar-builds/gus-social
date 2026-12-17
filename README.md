# AI Social Media Platform for a Local Restaurant

A working prototype I built for my Systems Analysis & Design class (IS 3060, Kennesaw State University, Fall 2026). The client was a real Kennesaw restaurant, one location of a restaurant chain. Running Facebook, Instagram, TikTok, and YouTube by hand is repetitive work for a store that also has a kitchen to run, every post has to follow the brand's rules, and corporate controls some of the accounts.

The platform lets the manager describe a post in plain words and attach a photo or video. AI drafts a version for each platform, the drafts get checked against the brand's rules, and every post goes through human approval before anything is published. Nothing goes live without a person signing off.

I took the project through the full SDLC on my own: requirements and use cases, then data flow diagrams and swimlanes, then a 16-table database design, architecture and wireframes, then this prototype.

## What it does

- **Create:** the manager picks one of 11 post types (special, event, behind-the-scenes, pie of the week, and so on), writes the idea, uploads media, and chooses the audience and platforms.
- **AI drafts:** Google Gemini writes two versions (A and B) for each platform: Facebook, Instagram, TikTok, and YouTube Shorts. Each draft is checked against the platform's character limit and hashtag range and the brand's rules (banned phrases, a local call to action, no copy-paste between platforms). A draft that fails gets one automatic rewrite.
- **Two-tier approval:** the store manager can Approve, Edit, Regenerate with feedback, or Reject. Posts that use the brand name then go to a corporate reviewer. Every decision is saved to an audit trail.
- **Publish:** approved Facebook posts are published right away or scheduled through the Facebook Graph API. Instagram, TikTok, and YouTube are run by corporate, so those posts become a downloadable package (media, caption, hashtags, and a recommended posting time).
- **Paid local ads:** the manager can request a boost on a published post, and corporate sets a monthly spending cap and approves or declines each request. This part is a request-and-approval flow only. No real ads are bought.
- **Home dashboard:** drafts, posts waiting for approval, scheduled and published counts, and a weekly posting goal. Each login only sees the screens for its role.

## Stack

| Layer | Tool |
|---|---|
| Web app | Next.js 16 (React 19, TypeScript), Tailwind CSS 4 |
| Form validation | Zod 4, checked again on the server |
| Database, logins, file storage | Supabase (Postgres, Auth, Storage) |
| Automation | n8n 2.47 (self-hosted), 3 workflows, 59 nodes |
| AI | Google Gemini API (`gemini-flash-latest`, with `gemini-flash-lite-latest` as a fallback) |
| Publishing | Facebook Graph API v24.0 (Pages API) |
| Testing | Node's built-in test runner, plus a row-level security test script |

## How it fits together

The dashboard handles the screens and the n8n workflows handle the automation. Each workflow starts from a webhook that only the dashboard can call (it checks a shared secret first), reads what it needs from Supabase, does its job, and ends. None of them wait on a person, so if n8n restarts in the middle of an approval nothing is lost. The next human decision starts the next workflow.

| Workflow | Started by | What it does | Nodes |
|---|---|---|---|
| WF1 Generate posts | Generate on the Create screen, or a Regenerate decision | Loads the post and the rules, builds one prompt per platform, calls Gemini (with a fallback model), checks every draft, rewrites any draft that broke a rule, and saves versions A and B | 26 |
| WF2 Route approval | Every Approve, Edit, Regenerate, Reject, or Return click | Applies the approval rules, closes the version that wasn't picked, sends brand posts to corporate, and asks WF1 for a new version on Regenerate | 12 |
| WF3 Publish or export | Schedule, Post to Facebook, or Download package | Re-checks the approvals on record, then posts or schedules to Facebook or records the export. It refuses anything that isn't fully approved, even if it's called directly | 21 |

The Code nodes in n8n run the same JavaScript files the unit tests run (`n8n/lib/generate.js`, `decide.js`, `publish.js`), so the rules tested locally are exactly the rules n8n runs.

**WF1 Generate posts**
![WF1 Generate posts in n8n](docs/screenshots/n8n-wf1-generate.png)

**WF2 Route approval**
![WF2 Route approval in n8n](docs/screenshots/n8n-wf2-route-approval.png)

**WF3 Publish or export**
![WF3 Publish or export in n8n](docs/screenshots/n8n-wf3-publish.png)

## Security

- Row-level security is on for all 16 tables. Store managers can only edit the wording of their own posts, and the corporate reviewer can only write corporate-tier approvals.
- Only n8n holds the Supabase service key, and only n8n can write publication records.
- Photos and videos are stored in a private bucket and served through short-lived signed links.
- Every API key and token lives in `.env.local`, which is git-ignored.

## Testing

```bash
npm run test:logic   # 26 unit tests: AI rule checks, approval rules, publish rules, ad rules
npm run test:rls     # 9 row-level security tests against the database (for example, corporate cannot approve as the store)
```

All 35 pass. I also ran the full flow end to end twice: create, AI drafts, store approval, corporate approval, a live Facebook post with a photo, and an Instagram export.

## Running it locally

It runs on a laptop, not a public URL, because it needs your own Supabase project, Gemini key, and Facebook Page token.

1. Install Node 22+ and run `npm install`.
2. Create `.env.local` with `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `N8N_WEBHOOK_SECRET` (32+ characters), and optionally `FB_PAGE_ID` and `FB_PAGE_ACCESS_TOKEN` for Facebook publishing.
3. Run `npm run db:migrate` and `npm run db:seed` to build the schema and create the demo logins. The passwords are written to a git-ignored local file.
4. Start n8n with `npm run n8n` (n8n needs Node 24), then load the workflows with `npm run n8n:deploy`.
5. Run `npm run dev` and open http://localhost:3000.

## What's designed but not built

- Email delivery of export packages. I didn't want to store an email password in a class prototype, so the export is a download instead.
- The daily metrics pull from the platforms, and the user-management page.
- Video uploads are capped at 50 MB (the Supabase free-tier limit) instead of the 500 MB in the requirements.
- Facebook video publishing is built but wasn't tested live.

Facebook testing used a test Page I created, not the restaurant's real page.
