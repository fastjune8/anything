// A small single-track VP8 review clip. Explicit frame timestamps keep software
// rendering stalls from shortening the capture or dropping its last scene.
export function reviewWebM(chunks,width,height,durationMs) {
  const bytes=n=>{const a=[];do{a.unshift(n&255);n=Math.floor(n/256);}while(n);return Buffer.from(a);};
  const size=n=>{let length=1;while(n>=2**(7*length)-1)length++;const a=Buffer.alloc(length);for(let i=length-1;i>=0;i--){a[i]=n&255;n=Math.floor(n/256);}a[0]|=1<<(8-length);return a;};
  const element=(id,data)=>{const payload=Array.isArray(data)?Buffer.concat(data):data;return Buffer.concat([bytes(id),size(payload.length),payload]);};
  const uint=(id,n)=>element(id,bytes(n)),str=(id,s)=>element(id,Buffer.from(s));
  const duration=Buffer.alloc(8);duration.writeDoubleBE(durationMs);
  const header=element(0x1a45dfa3,[uint(0x4286,1),uint(0x42f7,1),uint(0x42f2,4),uint(0x42f3,8),str(0x4282,'webm'),uint(0x4287,4),uint(0x4285,2)]);
  const info=element(0x1549a966,[uint(0x2ad7b1,1000000),element(0x4489,duration),str(0x4d80,'FRONTIER review'),str(0x5741,'FRONTIER review')]);
  const tracks=element(0x1654ae6b,[element(0xae,[uint(0xd7,1),uint(0x73c5,1),uint(0x83,1),uint(0x23e383,Math.round(durationMs*1000000/chunks.length)),str(0x86,'V_VP8'),element(0xe0,[uint(0xb0,width),uint(0xba,height)])])]);
  const groups=[];for(const chunk of chunks){if(chunk.type==='key'||!groups.length)groups.push([]);groups.at(-1).push(chunk);}
  const clusters=groups.map(group=>{
    const start=Math.round(group[0].timestamp/1000);
    const blocks=group.map(c=>{const head=Buffer.alloc(4);head[0]=0x81;head.writeInt16BE(Math.round(c.timestamp/1000)-start,1);head[3]=c.type==='key'?0x80:0;return element(0xa3,Buffer.concat([head,Buffer.from(c.data,'base64')]));});
    return {time:start,data:element(0x1f43b675,[uint(0xe7,start),...blocks])};
  });
  const seekHead=position=>{const pos=Buffer.alloc(8);pos.writeBigUInt64BE(BigInt(position));return element(0x114d9b74,[element(0x4dbb,[element(0x53ab,bytes(0x1c53bb6b)),element(0x53ac,pos)])]);};
  let offset=seekHead(0).length+info.length+tracks.length;
  const points=clusters.map(c=>{const point=element(0xbb,[uint(0xb3,c.time),element(0xb7,[uint(0xf7,1),uint(0xf1,offset)])]);offset+=c.data.length;return point;});
  const cues=element(0x1c53bb6b,points);
  return Buffer.concat([header,element(0x18538067,[seekHead(offset),info,tracks,...clusters.map(c=>c.data),cues])]);
}
