const sharp = require('sharp');
const fs = require('node:fs');
const path = require('node:path');
process.chdir(path.resolve(__dirname,'..'));
(async function(){
  const sizes=[16,20,24,32,40,48,64,128,256];
  const pngs=await Promise.all(sizes.map(n=>sharp('app/ui/logo.svg',{density:320}).resize(n,n).png().toBuffer()));
  const header=Buffer.alloc(6+16*sizes.length);
  header.writeUInt16LE(1,2); header.writeUInt16LE(sizes.length,4);
  let pos=header.length;
  sizes.forEach((n,i)=>{
    const j=6+i*16;
    header[j]=header[j+1]=n%256;
    header.writeUInt16LE(1,j+4);header.writeUInt16LE(32,j+6);
    header.writeUInt32LE(pngs[i].length,j+8);header.writeUInt32LE(pos,j+12);
    pos+=pngs[i].length;
  });
  fs.writeFileSync('src/Echo.ico',Buffer.concat([header,...pngs]));
})();

