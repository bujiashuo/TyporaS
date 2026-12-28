const { _electron: electron, expect } = require('@playwright/test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

(async () => {
  const root = path.resolve(__dirname, '..');
  const output = path.join(root, 'test-results', 'mermaid-labels-' + Date.now());
  await fs.mkdir(output, { recursive: true });
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const executablePath = process.argv[2] ? path.resolve(process.argv[2]) : undefined;
  const args = [...(executablePath ? [] : [root]), '--user-data-dir=' + path.join(output, 'profile')];
  const app = await electron.launch({ executablePath, args, env });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.waitForFunction(() => typeof window.editor?.setMarkdown === 'function');
    const markdown = `\`\`\`mermaid
flowchart TD
  A[开始] --> B[处理]
  B --> C[结束]
  style A fill:#dbeafe,stroke:#1d4ed8,color:#1e3a8a
  classDef done fill:#dcfce7,stroke:#15803d,color:#14532d
  class C done
\`\`\``;
    await page.evaluate(md => editor.setMarkdown(md, false), markdown);
    const canvas = page.locator('.document-editor:not([hidden]) .mermaid-canvas');
    await expect(canvas.locator('svg')).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => canvas.locator('foreignObject .nodeLabel').count()).toBeGreaterThanOrEqual(3);

    const report = await canvas.evaluate(root => {
      const labels = [...root.querySelectorAll('foreignObject .nodeLabel')];
      return labels.map(label => {
        const fo = label.closest('foreignObject');
        const text = (label.textContent || '').replace(/\s+/g, '');
        const style = getComputedStyle(label);
        const box = label.getBoundingClientRect();
        const foBox = fo?.getBoundingClientRect();
        return {
          text,
          fontSize: style.fontSize,
          lineHeight: style.lineHeight,
          width: Math.round(box.width),
          height: Math.round(box.height),
          foWidth: fo ? Math.round(foBox.width) : 0,
          foHeight: fo ? Math.round(foBox.height) : 0,
          clippedX: fo ? box.right - foBox.right > 1 || box.left - foBox.left < -1 : false,
          clippedY: fo ? box.bottom - foBox.bottom > 1 || box.top - foBox.top < -1 : false,
        };
      });
    });

    assert.deepEqual(report.map(item => item.text).sort(), ['处理', '开始', '结束']);
    for (const item of report) {
      assert.equal(item.fontSize, '16px', JSON.stringify(item));
      assert.ok(item.width >= 28, JSON.stringify(item));
      assert.ok(item.height >= 16, JSON.stringify(item));
      assert.equal(item.clippedX, false, JSON.stringify(item));
      assert.equal(item.clippedY, false, JSON.stringify(item));
    }

    await page.screenshot({ path: path.join(output, 'mermaid-labels.png') });
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
})().catch(error => {
  console.error(error);
  process.exit(1);
});
