import assert from "node:assert/strict";
export function snapshot(bytes){
  // Git's binary tree records have a NUL-terminated name followed by a 20-byte SHA-1.
  const nodes=[];
  for(let i=0;i<bytes.length;){
    const lf=bytes.indexOf(10,i);assert.ok(lf>i);
    const [id,kind,size]=bytes.toString("ascii",i,lf).split(" ");
    const data=bytes.subarray(lf+1,lf+1+Number(size));assert.equal(data.length,Number(size));i=lf+2+data.length;
    if(kind==="blob"){nodes.push({id,edition:data.toString()});continue;}
    assert.equal(kind,"tree");const links=[];
    for(let j=0;j<data.length;){
      const zero=data.indexOf(0,j);assert.ok(zero>j && zero+21<=data.length);
      links.push(data.subarray(zero+1,zero+21).toString("hex"));j=zero+21;
    }
    nodes.push({id,links});
  }
  return nodes;
}
