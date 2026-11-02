// Matrix-free, Jacobi-preconditioned conjugate gradient. Both unwrap systems
// are positive (semi)definite; storage grows with triangle count, not N squared.
export function solvePositiveSystem(rhs,diagonal,multiply,{tolerance=1e-10,maxIterations=Math.min(4000,rhs.length*6+80)}={}){
    const n=rhs.length,x=new Float64Array(n),r=Float64Array.from(rhs),p=new Float64Array(n),z=new Float64Array(n),ap=new Float64Array(n);
    let rz=0,bnorm=0;
    for(let i=0;i<n;i++){z[i]=r[i]/Math.max(diagonal[i],1e-30);p[i]=z[i];rz+=r[i]*z[i];bnorm+=r[i]*r[i];}
    if(!bnorm)return x;
    let residual=bnorm;
    for(let iter=0;iter<maxIterations;iter++){
        ap.fill(0);multiply(p,ap);let pap=0;for(let i=0;i<n;i++)pap+=p[i]*ap[i];
        if(!(pap>0)||!Number.isFinite(rz))break;
        const step=rz/pap;residual=0;
        for(let i=0;i<n;i++){x[i]+=step*p[i];r[i]-=step*ap[i];residual+=r[i]*r[i];}
        if(residual<bnorm*tolerance*tolerance)return x;
        let next=0;for(let i=0;i<n;i++){z[i]=r[i]/Math.max(diagonal[i],1e-30);next+=r[i]*z[i];}
        const beta=next/rz;for(let i=0;i<n;i++)p[i]=z[i]+beta*p[i];rz=next;
    }
    // Do not apply an unconverged solution to mesh UVs.
    return residual<bnorm*1e-12&&x.every(Number.isFinite)?x:null;
}

export function solveLeastSquares(rows,size,pins){
    const free=new Int32Array(size).fill(-1);let n=0;
    for(let i=0;i<size;i++)if(!pins.has(i))free[i]=n++;
    const rhs=new Float64Array(n),diagonal=new Float64Array(n),equations=[];
    for(const row of rows){let fixed=0;const entries=[];
        for(const [id,value] of row)if(pins.has(id))fixed-=value*pins.get(id);else entries.push([free[id],value]);
        for(const [id,value] of entries){rhs[id]+=value*fixed;diagonal[id]+=value*value;}equations.push(entries);
    }
    const result=solvePositiveSystem(rhs,diagonal,(p,out)=>{
        for(const row of equations){let v=0;for(const [id,a] of row)v+=a*p[id];for(const [id,a] of row)out[id]+=a*v;}
    });
    if(!result)return null;
    return Array.from({length:size},(_,i)=>pins.has(i)?pins.get(i):result[free[i]]);
}
