---
name: deploy-github-vercel
description: Deploy changes to GitHub and Vercel. Pushes all local changes to GitHub (origin/master), which triggers automatic Vercel deployment.
---

# Deploy to GitHub and Vercel Skill

## Description
Automates the deployment process: push all changes to GitHub, then verify Vercel deployment.

## When to Use
- User asks to "publish", "deploy", "push to GitHub and Vercel", "ship it", "انشر على github ثم vercel"
- After completing feature work that needs to be deployed

## Workflow
1. **Check git status** - Ensure there are changes to commit
2. **Stage all changes** - `git add -A`
3. **Commit changes** - Use conventional commit message format
4. **Push to GitHub** - `git push origin master`
5. **Verify Vercel deployment** - Check Vercel deployment status (auto-triggers on push to master)

## Required Tools
- `bash` - for git commands
- `webfetch` - to check Vercel deployment status (optional)

## Implementation

### Step 1: Check Git Status
```bash
cd "E:\SALGES\SALGES_pos" && git status
```

### Step 2: Stage All Changes
```bash
cd "E:\SALGES\SALGES_pos" && git add -A
```

### Step 3: Create Commit
Generate a conventional commit message based on changes:
```bash
cd "E:\SALGES\SALGES_pos" && git commit -m "chore: deploy updates"
```
Or more descriptive based on what changed.

### Step 4: Push to GitHub
```bash
cd "E:\SALGES\SALGES_pos" && git push origin master
```

### Step 5: Verify Vercel Deployment
Vercel auto-deploys on push to master. Check deployment at:
- https://salgespos.vercel.app (production)
- Or check Vercel dashboard

## Commit Message Convention
Use Conventional Commits format:
- `feat: add new feature`
- `fix: fix bug`
- `chore: update dependencies`
- `refactor: restructure code`
- `docs: update documentation`
- `style: formatting changes`
- `test: add tests`

## Configuration
- **Git Remote**: `origin` → `https://github.com/krayti1ac/salges-pos.git`
- **Branch**: `master`
- **Vercel Project**: Auto-connected to GitHub repo
- **Build Command**: `npm run build` (from vercel.json)
- **Install Command**: `npm install`
- **Framework**: Next.js

## Error Handling
- If git push fails: Check GitHub authentication (token/SSH)
- If Vercel deployment fails: Check Vercel dashboard for build logs
- Run `npm run lint` and `npm run typecheck` before deploying

## Example Prompt
"انشر على github ثم vercel" or "deploy to github and vercel"