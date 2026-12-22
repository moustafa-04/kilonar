// npm run demo [ar|en] [days]: writes demo-ar.json or demo-en.json, a backup of an invented person's
// weeks with the app. Restore it on a phone (Settings, Backup, Restore from a file) to see every screen full.
import { spawnSync } from 'node:child_process';

const [language = 'en', days = '100'] = process.argv.slice(2);
const file = `demo-${language}.json`;
const run = spawnSync('npx', ['jest', 'demo-test'], {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, TEST_LANGUAGE: language, DEMO_DAYS: days, DEMO_OUT: file },
});
if (run.status === 0) console.log(`\n${file}: ${days} days`);
process.exit(run.status ?? 1);
