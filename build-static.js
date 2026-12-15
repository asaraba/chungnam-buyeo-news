const fs = require('node:fs/promises');
const path = require('node:path');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const DIST_DIR = path.join(ROOT, 'dist');

async function copyFileEnsure(src, dest) {
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
}

async function buildStatic() {
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(path.join(DIST_DIR, 'data'), { recursive: true });

  // Copy frontend assets
  const publicFiles = ['index.html', 'styles.css', 'app.js'];
  for (const file of publicFiles) {
    await copyFileEnsure(path.join(PUBLIC_DIR, file), path.join(DIST_DIR, file));
  }

  // Copy collected JSON data
  for (const file of ['news-db.json', 'runs.json']) {
    const src = path.join(DATA_DIR, file);
    try {
      await copyFileEnsure(src, path.join(DIST_DIR, 'data', file));
    } catch {
      const fallback = file === 'news-db.json' ? { articles: [] } : { runs: [] };
      await fs.writeFile(path.join(DIST_DIR, 'data', file), JSON.stringify(fallback), 'utf8');
    }
  }

  // Ensure GitHub Pages serves files directly without Jekyll processing
  await fs.writeFile(path.join(DIST_DIR, '.nojekyll'), '', 'utf8');
  console.log(`[Build] 정적 배포 폴더 생성 완료: ${DIST_DIR}`);
}

buildStatic().catch((err) => {
  console.error('[Build] 실패:', err);
  process.exitCode = 1;
});
