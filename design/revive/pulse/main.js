// Standalone native preview. All state belongs to this view.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { theme } from "herdr";
import Revive, { toggle, button, checking } from "./dialog.js";
import { AGENTS, canRestore } from "./lib/core.js";
import { resetDemo, engine, addRecoveryCases } from "./simulation.js";

const forks = { f:["Fork right","fork-right"], d:["Below","fork-down"], t:["New tab","fork-tab"], w:["Worktree","branch"] };
const row = (gap=8) => h_flex().items_center().gap(gap);
const fill = () => div().flex_1();
const line = t => div().h(1).bg(t.border);
const tint = (color,a) => color ? color.slice(0,7)+a : color;
const text = (s,c,size=12) => div().text_size(size).text_color(c).child(s);
const mono = (s,c) => text(s,c,11).font_family("JetBrains Mono");
const icon = (name,c,size=15) => svg("mods/pulse/icons/"+name+".svg").size(size).flex_none().text_color(c);
const keycap = (key,ink) => mono(key,ink).px(4).py(1).rounded(4).bg(tint(ink,"16"));

export default class Pulse extends Revive {
  init(props,cx) {
    super.init(props,cx);
    this.reset();
    if (!checking()) {
      this.load(cx,{setup:true});
      this.loadMessages(cx);
      cx.spawn(async ctx=>{ await this.loadPrograms(); ctx.notify(); });
      cx.timer.after(120,()=>this.handle.focus());
    }
  }

  reset() {
    this.entries=resetDemo();
    this.index=0;
    this.loadedFocus=this.focus=this.entries[0].address;
    this.note=null;
    this.msgs=null;
    this.areas={};
    this.pending={};
    this.saveGen++;
    this.confirmGen++;
    this.confirmSend=false;
    this.page="sessions";
    this.auto=true;
    this.message="";
    this.version="0.22.0";
    this.job=0;
    this.snapshot=null;
    this.moreCases=false;
  }

  selectAddress(address,cx) {
    const fromRecovery=!!this.dashboard;
    const index=this.entries.findIndex(e=>e.address===address);
    if(index<0){
      this.dashboard.filter=this.dashboard.rows.find(r=>r.address===address)?.group;
      this.dashboard.results=[{address,text:"Demo · External workspace focus simulated",ok:true}];
      cx.notify();
      return;
    }
    this.index=index;
    this.loadedFocus=this.focus=address;
    this.dashboard=null;
    this.page="sessions";
    this.message="";
    this.note=null;
    this.handle.focus();
    if(fromRecovery)this.load(cx);
    cx.notify();
  }

  get interrupted(){return this.entries.filter(e=>e.state!=="running").length;}

  backFromSnapshot(cx) {
    super.backFromSnapshot(cx);
    if (!this.snapshotView) this.load(cx);
  }

  fork(entry,place,cx) {
    this.act(({right:"f",down:"d",tab:"t"})[place],cx);
  }

  confirmWorktree(cx) {
    const view=this.worktreeView;
    const branch=view.branch.value().trim();
    if(!branch) view.note="Enter a branch name.";
    else { view.note="Demo · Worktree fork preview: "+branch; view.done=true; }
    cx.notify();
  }

  resume(entry,cx) {
    cx.spawn(async ctx=>{
      await engine(["recovery","resume",entry.address]);
      this.message=entry.name+" resumed";
      this.load(ctx);
      ctx.notify();
    });
  }

  act(id,cx) {
    this.message="";
    this.note=null;
    if (id==="close") return this.close();
    if (id==="reset") { this.reset(); this.loadMessages(cx); }
    else if (typeof id==="number") return this.selectAddress(this.entries[id].address,cx);
    else if (id==="remember") return this.remember(this.current(),cx);
    else if (id==="resume") return this.resume(this.current(),cx);
    else if (id==="snapshots"||id==="recovery") {
      this.page="sessions";
      return id==="snapshots"?this.showSnapshots(cx):this.showRecovery(cx);
    }
    else if (id==="w") return this.previewWorktree(this.current(),cx);
    else if (id==="auto") this.auto=!this.auto;
    else if (id==="install") {
      if (this.job<3) this.job++;
      if (this.job===3) this.version="0.22.1";
    } else if (id==="rollback") {
      this.job=0; this.auto=false; this.version="0.22.0";
      this.message="Previous version restored";
    } else if (id==="confirm") {
      this.message=forks[this.page][0]+" · "+this.current().name+" · Simulated";
      this.page="sessions";
    } else this.page=id;
    cx.notify();
  }

  key(e,cx) {
    const k=e.key;
    if(this.dashboard||this.snapshotView||this.worktreeView||this.page==="messages")
      return super.key(e,cx);
    if(this.page!=="sessions"){
      if(k==="escape"){cx.stop_propagation();this.act("sessions",cx);}
      return;
    }
    if(["1","2","3","4","up","down"].includes(k)){
      cx.stop_propagation();
      const n=this.entries.length;
      this.act(k==="up"?(this.index+n-1)%n:k==="down"?(this.index+1)%n:Number(k)-1,cx);
      return;
    }
    if(k==="r")this.message="Refreshed";
    if(k==="m")this.message="";
    super.key(e,cx);
  }

  button(t,id,label,name,solid=false,key="") {
    const quiet=["reset","close","remember","sessions"].includes(id);
    const ink=solid?t.accent_foreground:quiet?t.muted:t.foreground;
    return row(6).id("pulse-"+id).h(key?34:30).px(key?9:10).rounded(8)
      .when(!quiet,b=>b.border_1().border_color(solid?t.accent:t.border).bg(solid?t.accent:t.raised))
      .cursor_pointer().hover(s=>solid?s.opacity(0.84):s.bg(t.hover))
      .on_click((_e,cx)=>this.act(id,cx))
      .when(id==="close",b=>b.accessibility_label("Close Pulse demo").tooltip("Close Pulse demo"))
      .child(icon(name,solid?ink:t.muted))
      .when(!!label,b=>b.child(text(label,ink).font_medium()))
      .when(id==="recovery"&&this.interrupted>0,b=>b.child(text(String(this.interrupted),t.ansi3,11).px(5).rounded(5).bg(tint(t.ansi3,"20"))))
      .when(!!key,b=>b.child(keycap(key,solid?ink:t.muted)));
  }

  status(t,i,compact=false) {
    const stopped=this.entries[i].state!=="running";
    const c=stopped?t.ansi3:t.ansi2;
    return row(5).when(!compact,b=>b.px(9).py(4).rounded(7).bg(tint(c,"16")))
      .child(compact&&!stopped?div().size(6).rounded(3).bg(c):icon(stopped?"alert":"pulse",c,13))
      .child(text(stopped?"Interrupted":"Running",c,11));
  }

  tile(t,i) {
    return this.agentTile(t,this.entries[i].rec.agent,32);
  }

  list(t) {
    return v_flex().w(290).p(12).gap(5).bg(t.background)
      .child(row().px(10).py(9).child(text("Sessions",t.foreground,13).font_semibold())
        .child(text(String(this.entries.length),t.muted,11).px(6).rounded(5).bg(t.raised)))
      .children(this.entries.map(({name,group,rec},i)=>{
        const agent=AGENTS[rec.agent].name;
        const active=this.index===i;
        return row(10).id("session-"+i).px(9).h(63).rounded(9).border_1()
          .border_color(active?tint(t.accent,"52"):t.background)
          .bg(active?tint(t.accent,"22"):t.background).cursor_pointer().hover(s=>s.bg(active?tint(t.accent,"30"):t.hover))
          .on_click((_e,cx)=>this.act(i,cx))
          .child(this.tile(t,i))
          .child(v_flex().flex_1().gap(3).min_w(0)
            .child(text(name,active?t.accent:t.foreground,13).font_semibold().truncate().tooltip(name))
            .child(text(group+" / "+agent,t.muted,11).truncate().tooltip(group+" / "+agent)))
          .child(this.status(t,i,true));
      }))
      .child(fill()).child(row(5).px(10).py(6).child(keycap("↑",t.muted)).child(keycap("↓",t.muted))
        .child(text("Select session",t.muted,11)));
  }

  details(t) {
    const i=this.index;
    const entry=this.current();
    const {name,group,rec,branch,address:term}=entry;
    const agent=AGENTS[rec.agent].name,id=rec.session;
    const stopped=entry.state!=="running";
    const panel=v_flex().flex_1().min_w(0).h_full().p(25).gap(11);
    if (this.page!=="sessions") {
      return panel.child(this.subpage(t));
    }
    return panel.child(row().child(this.tile(t,i)).child(text(agent,t.foreground,15).font_semibold())
        .child(mono(id,t.muted)).child(fill()).child(this.status(t,i)))
      .child(v_flex().mt(16).gap(4).child(mono(group+"  /  "+term,t.muted))
        .child(text(name,t.foreground,30).font_semibold().truncate().tooltip(name)))
      .child(row().child(icon("branch",t.accent)).child(mono(branch,t.accent).min_w(0).truncate().tooltip(branch)))
      .child(row().child(icon("folder",t.muted)).child(mono(rec.cwd,t.muted).min_w(0).truncate().tooltip(rec.cwd)))
      .child(fill())
      .child(line(t).mb(4))
      .child(row(6).flex_wrap()
        .when(stopped,b=>b.child(this.button(t,"resume","Resume","logo",true,"↵")))
        .children(Object.entries(forks).filter(([k])=>k!=="w"||!!entry.worktree)
          .map(([k,[label,ic]])=>this.button(t,k,label,ic,!stopped&&k==="f",k.toUpperCase()))))
      .child(row().h(30).when(entry.unrecorded,b=>b.child(this.button(t,"remember","Remember","bookmark"))
          .child(text("Include in recovery and new snapshots",t.muted,11)))
        .when(!entry.unrecorded,b=>b.child(text("Auto-resume",t.muted))
          .child(toggle(t,"session-auto",!!rec.auto,(_e,cx)=>this.setAuto(entry,!rec.auto,cx))))
        .when(!entry.unrecorded&&canRestore(rec.agent),b=>b.child(text("Continue",t.muted))
          .child(toggle(t,"session-restore",!!rec.restore,(_e,cx)=>this.setRestore(entry,!rec.restore,cx)))));
  }

  subpage(t) {
    const panel=v_flex().gap(16);
    const title=s=>row().child(text(s,t.foreground,23).font_semibold()).child(fill())
      .child(button(t,"pulse-sessions","Back",(_e,cx)=>this.act("sessions",cx),{icon:"back",hint:"Esc",small:true}));
    const note=s=>text(s,t.muted,13);
    const action=(...args)=>row().child(this.button(t,...args));
    if (this.page==="updates") {
      panel.child(title("Updates")).child(row().child(note("Automatic updates")).child(fill())
        .child(toggle(t,"pulse-auto",this.auto,(_e,cx)=>this.act("auto",cx))))
        .child(line(t)).child(text(["Revive 0.22.1 is available","Downloading and verifying release…","Validating and replacing Revive…","Revive 0.22.1 is installed"][this.job],t.foreground,14))
        .child(note("Step through the demo. No files will change."))
        .child(this.job===3?action("rollback","Restore 0.22.0","back"):action("install",this.job?"Next step":"Simulate update","download",true));
    } else {
      const {name,rec,branch}=this.current();
      const agent=AGENTS[rec.agent].name;
      panel.child(title(forks[this.page][0])).child(note(agent+"  /  "+name))
        .child(row().child(icon("branch",t.accent)).child(mono(branch,t.accent).min_w(0).truncate().tooltip(branch)))
        .child(note("Preview only. Your terminals and files stay unchanged."))
        .child(action("confirm","Simulate fork",forks[this.page][1],true));
    }
    return panel;
  }

  demoBadge(t) {
    return text("Pulse demo",t.accent,11).px(8).py(3).rounded(6).bg(tint(t.accent,"18"));
  }

  header(t) {
    const recovery=!!this.dashboard;
    const messages=this.page==="messages";
    const busy=this.dashboard?.busy||this.snapshotBusy;
    const back=(_e,cx)=>{
      if(messages) this.back(cx);
      else if(recovery) this.backFromRecovery(cx);
      else this.backFromSnapshot(cx);
    };
    return row(10).px(20).py(14)
      .child(icon("logo",t.accent,24))
      .child(text("Revive",t.foreground,17).font_semibold())
      .child(text("/",t.dim,16))
      .child(text(messages?"Reboot messages":recovery?"Recovery":"Snapshots",t.foreground,15).font_medium())
      .child(this.demoBadge(t))
      .child(fill())
      .when(recovery&&!this.moreCases&&!this.dashboard.pending,b=>b.child(button(t,"more-cases","More demo cases",(_e,cx)=>{
        addRecoveryCases();
        this.moreCases=true;
        this.dashboard.filter=null;
        this.dashboard.fetching=null;
        this.loadRecovery(cx);
      },{kind:"ghost",small:true,disabled:busy})))
      .child(button(t,messages?"messages-back":recovery?"recovery-back":"snapshot-back",
        this.dashboard?.pending?"Cancel":"Back",back,{icon:"back",hint:this.deleteId?null:"Esc",disabled:busy,small:true}))
      .when(!busy,b=>b.child(this.button(t,"close","","close")));
  }

  render(cx) {
    if(this.dashboard||this.snapshotView||this.worktreeView||this.page==="messages")return super.render(cx);
    const t=theme();
    const feedback=this.note?.text||this.message;
    const error=this.note?.level==="error";
    return v_flex().id("pulse").track_focus(this.handle).on_key_down((e,cx)=>this.key(e,cx)).w_full().bg(t.popover)
      .child(row(10).px(20).py(15).child(icon("logo",t.accent,25))
        .child(text("Revive",t.foreground,18).font_semibold()).child(mono("v"+this.version,t.muted))
        .child(this.demoBadge(t))
        .child(fill()).child(this.button(t,"recovery","Recovery","pulse"))
        .child(this.button(t,"snapshots","Snapshots","layers")).child(this.button(t,"close","","close")))
      .child(line(t)).child(h_flex().h(368).child(this.list(t)).child(div().w(1).bg(t.border)).child(this.details(t)))
      .child(line(t)).child(row(6).px(14).py(9)
        .child(icon(error?"alert":"check",error?t.ansi1:t.ansi2))
        .when(!!feedback,b=>b.child(text(feedback,error?t.ansi1:t.foreground).flex_1().min_w(0).truncate().tooltip(feedback)))
        .when(!feedback,b=>b.child(text("Ready",t.muted)).child(mono("3 agents · zsh",t.muted)).child(fill()))
        .child(this.button(t,"reset","Reset demo","refresh"))
        .child(button(t,"refresh","Refresh",(_e,ctx)=>{this.message="Refreshed";this.load(ctx);},{kind:"ghost",small:true,hint:"R"}))
        .child(button(t,"open-messages","Reboot messages",(_e,ctx)=>{this.message="";this.openMessages(ctx);},{kind:"ghost",small:true,hint:"M"})
          .when(!!this.msgs?.postOn,b=>b.child(div().size(6).rounded(3).bg(t.ansi2))))
        .child(this.button(t,"updates","Auto-update: "+(this.auto?"On":"Off"),"download")))
      .when(checking(),b=>b.children(this.checkPanels(t)));
  }
}
