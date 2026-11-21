const fs=require('node:fs'); const path=require('node:path');
const context=JSON.parse(fs.readFileSync(process.argv[process.argv.indexOf('--context')+1],'utf8'));
fs.writeFileSync(context.artifacts.status,JSON.stringify({status:'completed',send_message:true}));
fs.writeFileSync(context.artifacts.execution,'completed');
fs.writeFileSync(context.artifacts.message,'done');
