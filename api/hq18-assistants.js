const ROLES = Object.freeze({"executive_assistant":"Executive Assistant","personal_research_assistant":"Personal Research Assistant"});
const { timingSafeEqual } = require('node:crypto');
module.exports = async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST') return res.status(405).json({error:'POST required'});
  const secret=process.env.HQ_ACCESS_TOKEN, key=process.env.OPENAI_API_KEY;
  if(!secret || !key) return res.status(503).json({error:'Server configuration required: set HQ_ACCESS_TOKEN and OPENAI_API_KEY in Vercel.'});
  const supplied=String(req.headers.authorization||'');
  const expected='Bearer '+secret;
  if(Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return res.status(401).json({error:'Invalid access token'});
  let body=req.body;
  if(typeof body==='string'){try{body=JSON.parse(body)}catch{return res.status(400).json({error:'Invalid JSON'})}}
  const {agent_id,task}=body||{};
  if(typeof agent_id!=='string'||!Object.hasOwn(ROLES,agent_id)||typeof task!=='string'||!task.trim()||task.length>8000)return res.status(400).json({error:'Invalid assignment'});
  const role=ROLES[agent_id];
  const governance=/^(finance_|legal_)/.test(agent_id)?' For financial, legal and accounting matters, provide draft analysis only, distinguish assumptions from facts, state when licensed professional review is needed, and do not claim to submit filings, sign contracts, transfer funds, or provide definitive professional advice.':'';
  try {
    const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',instructions:'You are the '+role+' at M Creative Group. Deliver useful, practical work for the CEO. State assumptions and limitations. Do not claim external actions, file access, or persistent memory.'+governance,input:task,max_output_tokens:1800,store:false}),signal:AbortSignal.timeout(25000)});
    if(!r.ok){return res.status(502).json({error:r.status===429?'AI provider request failed (429). Check account billing, quota and rate limits.':'AI provider request failed ('+r.status+').'});}
    const d=await r.json();const output=(d.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('\n');
    return res.status(200).json({output:output||'No text returned.'});
  }catch(err){return res.status(502).json({error:'AI request failed or timed out.'});}
};
