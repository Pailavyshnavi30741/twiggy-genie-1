# Run, push and deploy (Windows PowerShell)
Order: 1 accounts, 2 run locally, 3 GitHub, 4 Render (backend), 5 Vercel (frontend), 6 verify, 7 submit.

## 1. Install and sign up
- Node.js 22.18 or newer (nodejs.org) and Git (git-scm.com). Check: `node -v`, `git --version`.
- Accounts: GitHub, Neon (neon.com), Render (render.com), Vercel (vercel.com), Google AI Studio (aistudio.google.com).
- In AI Studio create an API key and copy the exact code of a model that supports function calling.
- In Neon create a project in the Singapore region. Copy the DIRECT connection string (turn connection pooling off).
  Create a second project for testing.

## 2. Run locally
Unzip, then open PowerShell inside the `twiggy-genie` folder.
If npm says scripts are disabled: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

    npm ci
    npm run db:generate
    $env:DATABASE_URL="<live Neon connection string>"
    npm run db:migrate
    npm run db:import        # can take several minutes; expect 120 restaurants, 3000 dishes

Backend (window 1, same folder):

    $env:DATABASE_URL="<live Neon connection string>"
    $env:JWT_SECRET="<32 or more random characters>"
    $env:GEMINI_API_KEY="<key>"
    $env:GEMINI_MODEL="<model code>"
    npm start                # http://localhost:4000/health shows {"ok":true}

Frontend (window 2, same folder):

    npm run dev -w web       # open http://localhost:3000

Try: sign up, "Find vegetarian biryani under 500", open a menu, add, Review order, Place order, Orders page.
Restaurants follow India time, so late at night most are closed.

Tests and evaluation (use the TEST database, in a new window):

    $env:DATABASE_URL="<test Neon connection string>"
    npm run db:migrate
    npm run db:import
    npm test
    node scripts/evaluate.mjs                 # no key set: offline safety checks
    $env:GEMINI_API_KEY="<key>"; $env:GEMINI_MODEL="<model code>"
    node scripts/evaluate.mjs                 # real agent: writes docs/EVALUATION-agent.md

Copy the agent results into README.md. The brief requires them.

## 3. Push to GitHub
1. On github.com: New repository, name `twiggy-genie`, Public, do NOT add a README. It must be created after 21 Dec.
2. In the `twiggy-genie` folder:

        git init
        git add .
        git status               # no .env file, node_modules or .next may appear
        git commit -m "Twiggy Genie"
        git branch -M main
        git remote add origin https://github.com/<your-username>/twiggy-genie.git
        git push -u origin main

First push opens a browser to sign in. If Git asks who you are:
`git config --global user.name "Your Name"` and `git config --global user.email "you@example.com"`.
Later changes: `git add .`, `git commit -m "what changed"`, `git push`.
Never commit keys. If one is pushed, revoke it and make a new one.

## 4. Backend on Render
1. New, Blueprint, connect the repository. Render reads `render.yaml`.
2. Enter DATABASE_URL (live), GEMINI_API_KEY, GEMINI_MODEL. JWT_SECRET is generated.
3. In the service settings pick the Singapore region if offered (or add `region: singapore` to render.yaml before pushing).
4. Deploy, then open `https://<your-api>.onrender.com/health`.

Without Blueprint: New, Web Service; root directory empty;
build `npm ci --include=dev && npm run db:generate && npm run db:migrate`; start `npm start`;
add the same variables plus NODE_VERSION=22.24.0 and a JWT_SECRET.

## 5. Frontend on Vercel
1. Add New, Project, import the repository.
2. Root Directory: `apps/web`. Framework: Next.js.
3. Environment variable: `API_URL=https://<your-api>.onrender.com` (no slash at the end).
4. Deploy. If you change API_URL later, redeploy.

## 6. Verify the live site
- [ ] `<api>/health` and `<api>/health/db` return ok
- [ ] Website in a private window and on a phone: sign up, chat, cart, order, tracking
- [ ] Token request below works, and MCP Inspector lists 8 tools

        $body='{"diet":"veg","allergens":["peanut"],"city":"Hyderabad","budget":500}'
        (Invoke-RestMethod -Method Post -Uri https://<api>/api/eval/token -ContentType "application/json" -Body $body).token
        npx @modelcontextprotocol/inspector

  Transport Streamable HTTP, URL `https://<api>/mcp`, header `Authorization: Bearer <token>`.
