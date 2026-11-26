const fs=require('fs'),path=require('path');const dir=__dirname,publicDir=path.join(dir,'public');
let html=fs.readFileSync(path.join(publicDir,'index.html'),'utf8');
const css=fs.readFileSync(path.join(publicDir,'style.css'),'utf8');html=html.replace('<link rel="stylesheet" href="style.css">',()=>'<style>\n'+css+'\n</style>');
for(const file of ['config.js','core.js','report.js','app.js'])html=html.replace('<script src="'+file+'"></script>',()=>'<script>\n'+fs.readFileSync(path.join(publicDir,file),'utf8')+'\n</script>');
html=html.replace(/(?:src|href)="(assets\/[^"]+\.png)"/g,(attribute,file)=>attribute.replace(file,'data:image/png;base64,'+fs.readFileSync(path.join(publicDir,file)).toString('base64')));
html=html.replace('<link rel="manifest" href="manifest.webmanifest">','');
for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new (require('vm').Script)(match[1]);
fs.writeFileSync(path.join(dir,'Index.html'),html);fs.copyFileSync(path.join(publicDir,'core.js'),path.join(dir,'Metrics.gs'));
console.log('Built Index.html and Metrics.gs');
