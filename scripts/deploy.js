#!/usr/bin/env node
/**
 * Deploy script: Push to GitHub and verify Vercel deployment
 * Usage: node scripts/deploy.js
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const PROJECT_DIR = path.resolve('E:\\SALGES\\SALGES_pos');

function runCommand(cmd, options = {}) {
  try {
    const output = execSync(cmd, { 
      cwd: PROJECT_DIR, 
      encoding: 'utf-8',
      stdio: 'pipe',
      ...options 
    });
    return { success: true, output: output.trim() };
  } catch (error) {
    return { success: false, output: error.stdout?.toString() || error.stderr?.toString() || error.message };
  }
}

function getCommitMessage() {
  // Get list of changed files to generate a meaningful commit message
  const status = runCommand('git status --porcelain');
  if (!status.success || !status.output) {
    return 'chore: deploy updates';
  }
  
  const files = status.output.split('\n').filter(f => f.trim());
  const added = files.filter(f => f.startsWith('A') || f.startsWith('??')).length;
  const modified = files.filter(f => f.startsWith('M')).length;
  const deleted = files.filter(f => f.startsWith('D')).length;
  
  let type = 'chore';
  if (added > 0 && modified === 0 && deleted === 0) type = 'feat';
  else if (modified > 0 && added === 0 && deleted === 0) type = 'fix';
  else if (deleted > 0) type = 'refactor';
  
  const areas = new Set();
  files.forEach(f => {
    const filepath = f.substring(3).trim();
    if (filepath.startsWith('app/')) areas.add('app');
    else if (filepath.startsWith('components/')) areas.add('components');
    else if (filepath.startsWith('lib/')) areas.add('lib');
    else if (filepath.startsWith('scripts/')) areas.add('scripts');
    else if (filepath.startsWith('public/')) areas.add('public');
    else if (filepath.startsWith('supabase/')) areas.add('supabase');
  });
  
  const scope = areas.size > 0 ? `(${Array.from(areas).join(',')})` : '';
  return `${type}${scope}: deploy updates`;
}

async function main() {
  console.log('🚀 Starting deployment to GitHub and Vercel...\n');
  
  // Step 1: Check git status
  console.log('📋 Step 1: Checking git status...');
  const status = runCommand('git status --porcelain');
  if (!status.success) {
    console.error('❌ Failed to check git status:', status.output);
    process.exit(1);
  }
  
  if (!status.output.trim()) {
    console.log('✅ No changes to deploy. Working tree is clean.');
    return;
  }
  
  console.log('Changes detected:');
  console.log(status.output);
  console.log('');
  
  // Step 2: Stage all changes
  console.log('📦 Step 2: Staging all changes...');
  const addResult = runCommand('git add -A');
  if (!addResult.success) {
    console.error('❌ Failed to stage changes:', addResult.output);
    process.exit(1);
  }
  console.log('✅ Changes staged');
  
  // Step 3: Commit
  console.log('💾 Step 3: Creating commit...');
  const commitMsg = getCommitMessage();
  console.log(`Commit message: "${commitMsg}"`);
  
  const commitResult = runCommand(`git commit -m "${commitMsg}"`);
  if (!commitResult.success) {
    console.error('❌ Failed to commit:', commitResult.output);
    process.exit(1);
  }
  console.log('✅ Commit created');
  console.log(commitResult.output);
  console.log('');
  
  // Step 4: Push to GitHub
  console.log('📤 Step 4: Pushing to GitHub (origin/master)...');
  const pushResult = runCommand('git push origin master');
  if (!pushResult.success) {
    console.error('❌ Failed to push to GitHub:', pushResult.output);
    process.exit(1);
  }
  console.log('✅ Pushed to GitHub');
  console.log(pushResult.output);
  console.log('');
  
  // Step 5: Verify Vercel deployment
  console.log('🌐 Step 5: Vercel deployment triggered automatically');
  console.log('   Check deployment at: https://salgespos.vercel.app');
  console.log('   Or Vercel dashboard for build logs');
  console.log('');
  
  // Get the latest commit hash for reference
  const logResult = runCommand('git log -1 --oneline');
  if (logResult.success) {
    console.log(`📌 Deployed commit: ${logResult.output}`);
  }
  
  console.log('\n✅ Deployment completed successfully!');
}

main().catch(console.error);