import { DEFAULTS } from "./defaults.js";

// All fixtures are local to the preview. Never dispatch actions to real shells.
export const run = () => {};
export const notify = () => {};
export const shared = () => null;
export const setShared = () => {};
let entries, messages, snapshots, serial, inventory;
const sample = (agent,session,group,name,address,state,branch) => {
  const cwd="/demo/"+group.toLowerCase().replace(" ","-");
  return { address, state, where:group+" / "+name, group, name, branch,
    rec:{agent,session,cwd,flags:[],auto:true}, forkable:true,
    worktree:agent==="codex"?{id:session,branch,root:cwd,commit:"41da2fc8",suggestedBranch:branch+"-fork",
      target:cwd+"-fork",folder:cwd+"-fork",changes:{staged:1,unstaged:0,untracked:2}}:null };
};
function save(name,rows) {
  const records=rows.map(e=>({...e.rec,workspace:e.group,terminal:e.name,git:{ref:e.branch}}));
  const snapshot={name,id:"demo"+(++serial),entries:records,count:rows.length,created:Date.now()};
  snapshots.unshift(snapshot);
  return snapshot;
}
export function resetDemo(){
  entries=[
    sample("codex","a72d8e9b","Storefront","Checkout","t12","running","feature/checkout"),
    sample("claude","d589e3a2","Services","Payments","t08","interrupted","fix/retry"),
    sample("codex","1b04c8fa","Storefront","Cart","t14","running","feature/cart"),
    sample("pi","762aa38b","Design system","Tokens","t03","running","theme/tokens"),
  ];
  entries[0].unrecorded=true;
  entries[0].rememberable=true;
  entries[3].rec.auto=false;
  inventory=[];
  messages={...DEFAULTS,defaults:DEFAULTS,postOn:false};
  serial=0;
  snapshots=[];
  save("Storefront",[entries[0],entries[2]]);
  save("Before reboot",entries);
  return entries;
}

// Include records from other workspaces for batch and failure-state previews.
export function addRecoveryCases(){
  inventory=[
    ["Search","recoverable","resume","Lost to a restart."],
    ["Indexer","recoverable","resume","Session interrupted."],
    ["Worker","failed","resume","The last resume request failed."],
    ["Archive","missing","forget","Session data could not be found."],
    ["Docs","saved",null,"Saved for later."],
  ].map(([name,category,action,reason],i)=>({
    ...sample("codex","demo-"+i,"Backend",name,"t"+(30+i),"interrupted","main"),
    category,action,reason,
  }));
}

function request([command,a,b,...args]){
  const find=address=>entries.find(e=>e.address===address);
  const snap=()=>snapshots.find(s=>s.id===a);
  switch(command){
    case "list": return {entries,setup:{codex:true,claude:true,pi:true,shell:{zsh:true}}};
    case "messages": {
      const changes=[b,...args];
      if(a==="set") for(let i=0;i<changes.length;i+=2){
        const key=changes[i].slice(2),value=changes[i+1];
        if(key==="post-on") messages.postOn=value==="on";
        else if(key==="reset") messages[value]=DEFAULTS[value];
        else messages[key]=value;
      }
      return messages;
    }
    case "broadcast": return {sent:entries.filter(e=>e.state==="running").map(e=>({terminal:e.address}))};
    case "recovery":
      if(a==="resume") (find(b)??inventory.find(e=>e.address===b)).state="running";
      if(a==="forget") inventory=inventory.filter(e=>e.address!==b);
      return {entries:[...entries,...inventory].map(e=>({...e,key:e.address,group:e.state==="running"?"running":e.category??"recoverable",
        action:e.state==="running"?null:e.category?e.action:"resume",reason:e.state==="running"?"Active in this terminal.":e.reason??"Interrupted before completion."}))};
    case "adopt": find(a).unrecorded=false; break;
    case "auto": case "restore": find(a).rec[command]=b==="on"; break;
    case "snapshot-list": return snapshots;
    case "snapshot-show": return snap();
    case "snapshot-save": return save(a,entries.filter(e=>!e.unrecorded));
    case "snapshot-delete": snapshots=snapshots.filter(s=>s.id!==a);break;
    case "snapshot-prepare": {
      const rec=snap().entries[b];
      return entries.some(e=>e.rec.session===rec.session&&e.state==="running")
        ? {reason:"already-running"} : {...rec,token:"demo"};
    }
    case "snapshot-can-submit": return {argv:[],place:"tab"};
    case "snapshot-ack": {
      const e=entries.find(e=>e.rec.session===b);
      if(e)e.state="running";
      break;
    }
    case "snapshot-release": return {status:"released"};
    default: throw Error("Unsupported demo request: "+command);
  }
  return {};
}
export async function engine(args) {
  try { return {ok:true,out:JSON.stringify(request(args))}; }
  catch(error){return {ok:false,error:error.message};}
}
