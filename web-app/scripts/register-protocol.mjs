import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
if(process.platform!=='linux'){console.log('Windows: pnpm dev:desktop で登録。macOS: カスタムURLにはパッケージ化済み.appが必要です。READMEを参照。');process.exit(0);}
const require=createRequire(path.resolve('apps/desktop/package.json'));const electron=require('electron');
const application=path.resolve('apps/desktop');
const quote=value=>'"'+value.replace(/[\\"`$]/g,'\\$&')+'"';
const dir=path.join(homedir(),'.local/share/applications');await mkdir(dir,{recursive:true});
await writeFile(path.join(dir,'expense-cua.desktop'),[
 '[Desktop Entry]', 'Type=Application', 'Name=Expense CUA Login',
 `Exec=${quote(electron)} ${quote(application)} %u`,
 'Terminal=false', 'MimeType=x-scheme-handler/expense-cua;', ''
].join('\n'));
execFileSync('xdg-mime',['default','expense-cua.desktop','x-scheme-handler/expense-cua']);
console.log('expense-cua:// ハンドラを登録しました。');
