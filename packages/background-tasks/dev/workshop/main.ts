import { join } from 'node:path';
import { saveWhole } from './copies';
import { runWorkshop } from './workshop';

// 앱 하나를 따로 띄운다. 시험이 이 프로세스를 아무 때나 강제로 끈다
const [dir, seed] = process.argv.slice(2) as [string, string];
const state = await runWorkshop(dir, Number(seed));
await saveWhole(join(dir, 'app', 'final.json'), JSON.stringify(state));
process.exit(0);
