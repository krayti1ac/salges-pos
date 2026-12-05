# Deploy to GitHub and Vercel Skill

## Description
This skill automates the deployment process: push all changes to GitHub, then trigger/verify Vercel deployment.

## When to Use
- User asks to "publish", "deploy", "push to GitHub and Vercel", "ship it", or similar
- After completing feature work that needs to be deployed

## Workflow
1. **Check git status** - Ensure there are changes to commit
2. **Stage all changes** - `git add -A`
3. **Commit changes** - Use conventional commit message format
4. **Push to GitHub** - `git push origin master`
5. **Verify Vercel deployment** - Check Vercel deployment status (auto-triggers on push to master)

## Commands

### Git Commands
```bash
# Check status
git status

# Stage all changes
git add -A

# Commit with conventional message
git commit -m "type(scope): description"

# Push to origin/master
git push origin master
```

### Vercel Commands (if needed)
```bash
# Check Vercel deployment status (requires Vercel CLI)
vercel inspect <deployment-url>

# Or check via GitHub Actions / Vercel dashboard
```

## Commit Message Convention
Use Conventional Commits format:
- `feat: add new feature`
- `fix: fix bug`
- `chore: update dependencies`
- `refactor: restructure code`
- `docs: update documentation`
- `style: formatting changes`
- `test: add tests`

## Implementation Notes
- Vercel is configured to auto-deploy on push to `master` branch
- The `vercel.json` in project root configures the build
- Build command: `npm run build`
- Install command: `npm install`
- Framework: Next.js

## Error Handling
- If git push fails, check authentication (GitHub token/SSH)
- If Vercel deployment fails, check Vercel dashboard for build logs
- Ensure all tests pass before deploying (run `npm run lint` and `npm run typecheck`)

## Example Usage
When user says "انشر على github ثم vercel" or "deploy to github and vercel":
1. Run git status to see changes
2. Stage and commit all changes
3. Push to GitHub
4. Confirm Vercel deployment triggered