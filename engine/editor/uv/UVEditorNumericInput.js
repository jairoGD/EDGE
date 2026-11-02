// Match the viewport's scalar input convention: free G moves screen-right/U,
// R is in degrees, and S is a scale factor relative to the gesture baseline.
export function editUVNumericText(text,event){
    if(event.ctrlKey||event.metaKey||event.altKey)return null;
    const code=event.code||'',key=event.key||'';
    if(code==='Backspace'||key==='Backspace')return text.slice(0,-1);
    if(code==='Delete'||key==='Delete')return'';
    if(code==='Minus'||code==='NumpadSubtract'||key==='-')return text.startsWith('-')?text.slice(1):`-${text}`;
    if(['Period','Comma','NumpadDecimal'].includes(code)||key==='.'||key===',')return text.includes('.')?text:`${text||'0'}.`;
    const digit=/^(Digit|Numpad)[0-9]$/.test(code)?code.at(-1):/^[0-9]$/.test(key)?key:null;
    if(digit!==null)return text.length<24?text+digit:text;
    return null;
}

export function uvNumericParameters(tool,text,axis=null){
    const valid=/^-?(?:\d+\.?\d*|\.\d+)$/.test(text)&&Number.isFinite(Number(text));
    const amount=valid?Number(text):tool==='scale'?1:0;
    if(tool==='rotate')return{angle:amount*Math.PI/180};
    if(tool==='scale')return{sx:axis==='v'?1:amount,sy:axis==='u'?1:amount};
    return{du:axis==='v'?0:amount,dv:axis==='v'?amount:0};
}
