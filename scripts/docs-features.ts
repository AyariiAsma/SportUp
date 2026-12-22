import fs from 'node:fs';
import path from 'node:path';
import { FEATURE_PRESETS, FEATURE_REGISTRY } from '../packages/shared/src/config/features';

const ROOT = path.resolve(__dirname, '..');
const README_PATH = path.join(ROOT, 'README.md');
const START_MARKER = '<!-- FEATURE_MATRIX_START -->';
const END_MARKER = '<!-- FEATURE_MATRIX_END -->';

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|');
}

function generateMatrixTable(): string {
  const header = [
    '| Key | Name | Category | Default | Hard Deps | Soft Deps | Locked | Presets (M/S/F) | Screens & Routes |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];

  const rows = FEATURE_REGISTRY.map((f) => {
    const hard = f.dependsOn.length ? f.dependsOn.map((d) => `\`${d}\``).join(', ') : '—';
    const soft = f.softDependsOn.length ? f.softDependsOn.map((d) => `\`${d}\``).join(', ') : '—';
    const defState = f.defaultEnabled ? 'ON' : 'OFF';
    const locked = f.lockedOn ? 'Yes' : 'No';
    const presets = `${FEATURE_PRESETS.MINIMAL[f.key] ? 'ON' : 'OFF'} / ${
      FEATURE_PRESETS.STANDARD[f.key] ? 'ON' : 'OFF'
    } / ${FEATURE_PRESETS.FULL[f.key] ? 'ON' : 'OFF'}`;
    const controls = [
      ...f.controls.screens.slice(0, 3).map((s) => `\`${s}\``),
      ...f.controls.apiRoutes.slice(0, 2).map((r) => `\`${r}\``),
    ].join(', ');

    return `| \`${f.key}\` | ${escapeCell(f.label.en)} | \`${f.category}\` | ${defState} | ${hard} | ${soft} | ${locked} | ${presets} | ${escapeCell(
      controls || '—'
    )} |`;
  });

  return `${START_MARKER}\n${[...header, ...rows].join('\n')}\n${END_MARKER}`;
}

function main() {
  const isCheck = process.argv.includes('--check');
  const readme = fs.readFileSync(README_PATH, 'utf8');
  const startIdx = readme.indexOf(START_MARKER);
  const endIdx = readme.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    console.error(
      `Missing ${START_MARKER} / ${END_MARKER} markers in README.md`
    );
    process.exit(1);
  }

  const generated = generateMatrixTable();
  const current = readme.slice(startIdx, endIdx + END_MARKER.length);

  if (isCheck) {
    if (current !== generated) {
      console.error(
        'README.md Feature Matrix is out of date. Run `npm run docs:features` and commit the result.'
      );
      process.exit(1);
    }
    console.log('README.md Feature Matrix is up to date.');
    return;
  }

  const updated =
    readme.slice(0, startIdx) + generated + readme.slice(endIdx + END_MARKER.length);
  fs.writeFileSync(README_PATH, updated, 'utf8');
  console.log('Updated README.md Feature Matrix.');
}

main();
