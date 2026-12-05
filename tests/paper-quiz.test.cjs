const test = require("node:test");
const assert = require("node:assert/strict");
const { readSheet, bubble, sheetMarkup } = require("../lib/paper-quiz.ts");

test("reads single marks on a tilted sheet and flags blank, multiple and faint marks", () => {
  const width=520, height=820;
  const data=new Uint8ClampedArray(width*height*4).fill(245);
  function project(x,y) {
    const w=1+0.00025*y;
    return {x:(50+x+0.09*y)/w,y:(40+0.08*x+y)/w};
  }
  function mark(row,col,light=20) {
    const b=bubble(row,col), center=project(b.x,b.y);
    for(let y=Math.floor(center.y-7);y<=center.y+7;y++) {
      for(let x=Math.floor(center.x-7);x<=center.x+7;x++) {
        if(Math.hypot(x-center.x,y-center.y)>6.5)continue;
        const i=4*(y*width+x);
        data[i]=data[i+1]=data[i+2]=light;
      }
    }
  }
  mark(0,0); mark(1,3); mark(3,1); mark(3,2); mark(4,2,195); mark(19,1);
  const corners=[[0,0],[360,0],[360,640],[0,640]].map(([x,y])=>project(x,y));
  const read=readSheet({width,height,data},corners,20);
  assert.deepEqual(read.slice(0,5),["A","D","?","?","?"]);
  assert.equal(read[19],"B");
  assert.throws(()=>readSheet({width,height,data},corners.toReversed(),5));
});
test("print sheet includes four alignment dots and eighty empty bubbles",()=>{
  const svg=sheetMarkup();
  assert.equal((svg.match(/<circle /g)||[]).length,84);
  assert.equal((svg.match(/fill="white"/g)||[]).length,80);
});
