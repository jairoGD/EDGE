/* SPDX-FileCopyrightText: 2023 Blender Authors
 * SPDX-License-Identifier: GPL-2.0-or-later
 * JavaScript adaptation of p_chart_abf_solve / p_abf_matrix_invert from
 * Blender geometry/intern/uv_parametrizer.cc. See BLENDER-UV-NOTICE.md.
 */
import {solvePositiveSystem} from './UVSparseSolver.js?v=1';
import {sub,dot,norm} from './UVChartGeometry.js?v=1';

export function triangleAngles(chart){
    return chart.triangles.flatMap(t=>t.map((v,i)=>{
        const a=sub(chart.positions[t[(i+1)%3]],chart.positions[v]),b=sub(chart.positions[t[(i+2)%3]],chart.positions[v]);
        return Math.max(1e-6,Math.min(Math.PI-1e-6,Math.acos(Math.max(-1,Math.min(1,dot(a,b)/(norm(a)*norm(b)))))));
    }));
}

// The triangle constraints, interior angle sums and sine-product length
// constraints are Blender's ABF system. Its face block is eliminated here as
// a matrix-free Schur complement, replacing Eigen without a dense NxN matrix.
export function optimizeChartAngles(chart,original){
    const stars=chart.positions.map(()=>[]);
    chart.triangles.forEach((t,f)=>t.forEach((v,c)=>stars[v].push(f*3+c)));
    const interior=stars.flatMap((star,v)=>!chart.boundary.has(v)&&star.length?[star]:[]),ni=interior.length;
    if(!ni)return original;
    const alpha=Float64Array.from(original),beta=Float64Array.from(original),weight=Float64Array.from(original,a=>2/(a*a));
    const lambdaT=new Float64Array(chart.triangles.length),lambda=new Float64Array(ni*2);
    lambda.fill(1,ni);
    for(const star of interior){const sum=star.reduce((s,i)=>s+beta[i],0);for(const i of star)alpha[i]=beta[i]*=2*Math.PI/sum;}
    const next=i=>Math.floor(i/3)*3+(i+1)%3,prev=i=>Math.floor(i/3)*3+(i+2)%3;
    for(let iteration=0;iteration<20;iteration++){
        const sine=Array.from(alpha,Math.sin),cosine=Array.from(alpha,Math.cos),constraints=[];
        interior.forEach((star,v)=>{
            const plus=star.map(next),minus=star.map(prev),product=ids=>ids.reduce((s,i)=>s*sine[i],1);
            const derivative=ids=>ids.map((id,k)=>[id,cosine[id]*ids.reduce((s,j,l)=>l===k?s:s*sine[j],1)]);
            constraints[v]={value:star.reduce((s,i)=>s+alpha[i],-2*Math.PI),entries:star.map(i=>[i,1])};
            constraints[v+ni]={value:product(plus)-product(minus),entries:[...derivative(plus),...derivative(minus).map(([i,d])=>[i,-d])]};
        });
        const bAlpha=Float64Array.from(alpha,(a,i)=>-(a-beta[i])*weight[i]-lambdaT[Math.floor(i/3)]);
        constraints.forEach((c,r)=>{for(const [i,d] of c.entries)bAlpha[i]-=lambda[r]*d;});
        const triangleResidual=chart.triangles.map((_,f)=>alpha[f*3]+alpha[f*3+1]+alpha[f*3+2]-Math.PI);
        let error=0;for(const g of bAlpha)error+=g*g;for(const c of constraints)error+=c.value*c.value;for(const v of triangleResidual)error+=v*v;
        if(error<1e-8)return [...alpha];
        const blocks=chart.triangles.map((_,f)=>{
            const inv=[0,1,2].map(c=>1/weight[3*f+c]);return{inv,si:1/(inv[0]+inv[1]+inv[2]),entries:new Map()};
        });
        constraints.forEach((c,r)=>{for(const [i,d] of c.entries){const b=blocks[Math.floor(i/3)];
            if(!b.entries.has(r))b.entries.set(r,[0,0,0]);b.entries.get(r)[i%3]+=d;}});
        const rhs=Float64Array.from(constraints,c=>c.value),diag=new Float64Array(ni*2);
        blocks.forEach((b,f)=>{
            b.bstar=triangleResidual[f]+b.inv.reduce((s,inv,c)=>s+inv*bAlpha[f*3+c],0);
            b.entries=[...b.entries];
            for(const [r,j] of b.entries){let sum=0,q=0;
                for(let c=0;c<3;c++){sum+=j[c]*b.inv[c];q+=j[c]*j[c]*b.inv[c];rhs[r]-=j[c]*b.inv[c]*(b.si*b.bstar-bAlpha[f*3+c]);}
                diag[r]+=Math.max(0,q-b.si*sum*sum);
            }
        });
        const damping=Float64Array.from(diag,d=>Math.max(1e-14,d*1e-12));
        const step=solvePositiveSystem(rhs,diag,(p,out)=>{
            for(const b of blocks){const v=[0,0,0];for(const [r,j] of b.entries)for(let c=0;c<3;c++)v[c]+=j[c]*p[r];
                const sum=b.inv.reduce((s,d,c)=>s+d*v[c],0);
                for(const [r,j] of b.entries)for(let c=0;c<3;c++)out[r]+=j[c]*b.inv[c]*(v[c]-b.si*sum);
            }
            for(let i=0;i<out.length;i++)out[i]+=damping[i]*p[i];
        },{tolerance:1e-9});
        if(!step)return original; // Blender likewise falls back to geometric angles if ABF fails.
        blocks.forEach((b,f)=>{
            const pre=[0,0,0];for(const [r,j] of b.entries)for(let c=0;c<3;c++)pre[c]+=b.inv[c]*j[c]*step[r];
            const dl=b.si*(b.bstar-pre[0]-pre[1]-pre[2]);lambdaT[f]+=dl;
            for(let c=0;c<3;c++){const i=f*3+c;alpha[i]=Math.max(1e-6,Math.min(Math.PI-1e-6,alpha[i]+(bAlpha[i]-dl)/weight[i]-pre[c]));}
        });
        for(let i=0;i<lambda.length;i++)lambda[i]+=step[i];
    }
    return original;
}
