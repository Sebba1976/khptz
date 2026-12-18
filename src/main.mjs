import { ensureService } from './app.mjs';
import { openDashboard } from './platform.mjs';
import { VERSION } from './version.mjs';
import { resumeStudio } from './studio-stop.mjs';
try {
  resumeStudio();
  const app = await ensureService();
  console.log(`KH Studio ${VERSION} — http://127.0.0.1:19101`);
  if (process.argv.includes('--open')) openDashboard();
  if (app) for (const signal of ['SIGINT','SIGTERM']) process.on(signal, async () => { await app.close(); process.exit(0); });
} catch(error) { console.error(error.message); process.exitCode = 1; }
