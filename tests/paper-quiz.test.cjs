const test = require("node:test");
const assert = require("node:assert/strict");
const { readSheet, bubble, sheetMarkup, sheetLayout, validItemCount } = require("../lib/paper-quiz.ts");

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

test("custom sheets contain exactly four bubbles per question, plus four dots",()=>{
  for(const count of [1,10,20,21,25,30,50,51,75,100]){
    const svg=sheetMarkup(count,"Term Examination");
    assert.equal((svg.match(/<circle /g)||[]).length,count*4+4);
    assert.equal((svg.match(/r="8" stroke="black" fill="white"/g)||[]).length,count*4);
    assert.ok(svg.includes("Term Examination · "+count+" items"));
    const layout=sheetLayout(count);
    for(let row=0;row<count;row++)for(let col=0;col<4;col++){
      const p=bubble(row,col,count);
      assert.ok(p.x>12&&p.x<layout.width-12&&p.y>12&&p.y<layout.height-12);
    }
  }
  for(const count of [0,101,1.5,NaN]){assert.equal(validItemCount(count),false);assert.throws(()=>sheetMarkup(count));}
});
test("scans first and last items across custom multi-column sheets",()=>{
  for(const count of [21,25,50,51,75,100]){
    const layout=sheetLayout(count), width=layout.width*2+40,height=layout.height*2+40;
    const data=new Uint8ClampedArray(width*height*4).fill(245);
    const project=(x,y)=>({x:20+x*2,y:20+y*2});
    for(const [row,col] of [[0,0],[count-1,3]]){
      const p=bubble(row,col,count),c=project(p.x,p.y);
      for(let y=c.y-10;y<=c.y+10;y++)for(let x=c.x-10;x<=c.x+10;x++){
        if(Math.hypot(x-c.x,y-c.y)>10)continue;
        const i=4*(y*width+x);data[i]=data[i+1]=data[i+2]=15;
      }
    }
    const corners=[[0,0],[layout.width,0],[layout.width,layout.height],[0,layout.height]].map(([x,y])=>project(x,y));
    const result=readSheet({width,height,data},corners,count);
    assert.equal(result.length,count);
    assert.equal(result[0],"A");assert.equal(result[count-1],"D");assert.equal(result[1],"?");
  }
});
