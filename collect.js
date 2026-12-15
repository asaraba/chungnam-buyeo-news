const { runCollection } = require('./src/collector');

(async () => {
  console.log('[NewsMoa] 충남교육청 · 부여교육지원청 · 부여고등학교 뉴스 수집 시작...');
  try {
    const result = await runCollection('cli');
    console.log('[NewsMoa] 수집 완료:', JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('[NewsMoa] 수집 실패:', err);
    process.exitCode = 1;
  }
})();
