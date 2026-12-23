import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

test('Guard: no static imports or bundling of massive JSON files in client components or shared modules', () => {
  const chunksDir = path.join(process.cwd(), '.next', 'static', 'chunks');
  
  if (!fs.existsSync(chunksDir)) {
    console.log('Chunks directory not found, skipping chunk content analysis');
    return;
  }

  const chunkFiles = fs.readdirSync(chunksDir).filter(f => f.endsWith('.js'));
  
  // Check that no single chunk exceeds 500KB (massive bloat warning)
  for (const file of chunkFiles) {
    const filePath = path.join(chunksDir, file);
    const stats = fs.statSync(filePath);
    const sizeKB = stats.size / 1024;
    
    // No JS chunk should exceed 500 KB uncompressed in Next.js build output
    assert.ok(
      sizeKB < 500, 
      `Chunk ${file} is too large (${sizeKB.toFixed(1)} KB). Possible JSON or heavy asset leak.`
    );
  }
});
