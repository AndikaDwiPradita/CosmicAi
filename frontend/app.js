const invoke = window.__TAURI__?.core?.invoke;
const $ = (id) => document.getElementById(id);
const state = { page: "chat", model: "", models: [], messages: [], conversations: JSON.parse(localStorage.getItem("cosmic_conversations") || "[]"), activeConversationId: null, busy: false };
function selectedModelName() { return state.models.find(m => m.id === state.model)?.name || state.model || "Pilih model"; }
const settings = JSON.parse(localStorage.getItem("cosmic_settings") || "{}");
$("temperature").value = settings.temperature ?? 0.7;
$("tempValue").textContent = Number($("temperature").value).toFixed(1);

function toast(message) { const el=$("toast"); el.textContent=message; el.classList.add("show"); setTimeout(()=>el.classList.remove("show"),2600); }
function persist() { localStorage.setItem("cosmic_conversations", JSON.stringify(state.conversations)); }
function setPage(page) {
  state.page=page;
  document.querySelectorAll(".page").forEach(el=>el.classList.remove("active"));
  document.querySelectorAll(".nav-item").forEach(el=>el.classList.toggle("active",el.dataset.page===page));
  const target = $(page+"Page"); if(target) target.classList.add("active");
  $("pageTitle").innerHTML = ({chat:"Chat AI",agents:"AI Agent Team",models:"Model AI",history:"Riwayat Chat",settings:"Pengaturan"})[page] + ' <span>/</span> Cosmic Ai';
  closeSidebar();
  if(page==="history") renderHistory();
  if(page==="models") renderModels();
}
function openSidebar(){ $("sidebar").classList.add("open"); $("scrim").classList.add("show"); }
function closeSidebar(){ $("sidebar").classList.remove("open"); $("scrim").classList.remove("show"); }
function newChat(){ state.messages=[]; state.activeConversationId=null; $("messages").innerHTML=""; $("messages").classList.remove("visible"); $("welcome").style.display="block"; setPage("chat"); $("promptInput").focus(); }
function appendInlineMarkdown(parent, text) {
  const pattern = /(\*\*[\s\S]+?\*\*|__[\s\S]+?__|~~[\s\S]+?~~|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parent.append(document.createTextNode(text.slice(last, match.index)));
    const token = match[0];
    let node;
    if (token.startsWith("**") || token.startsWith("__")) {
      node = document.createElement("strong");
      appendInlineMarkdown(node, token.slice(2, -2));
    } else if (token.startsWith("~~")) {
      node = document.createElement("del");
      appendInlineMarkdown(node, token.slice(2, -2));
    } else if (token.startsWith("`")) {
      node = document.createElement("code");
      node.textContent = token.slice(1, -1);
    } else if (token.startsWith("*") || token.startsWith("_")) {
      node = document.createElement("em");
      appendInlineMarkdown(node, token.slice(1, -1));
    } else {
      node = document.createElement("a");
      node.href = match[3];
      node.target = "_blank";
      node.rel = "noopener noreferrer";
      node.textContent = match[2];
    }
    parent.append(node);
    last = match.index + token.length;
  }
  if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}
function renderMarkdown(container, markdown) {
  container.replaceChildren();
  const lines = String(markdown ?? "").replace(/\r\n?/g, "\n").split("\n");
  let paragraph = [];
  let list = null;
  let code = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const p = document.createElement("p");
    paragraph.forEach((line, index) => {
      if (index) p.append(document.createElement("br"));
      appendInlineMarkdown(p, line);
    });
    container.append(p);
    paragraph = [];
  };
  const closeList = () => { list = null; };
  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      flushParagraph(); closeList();
      if (code) {
        const pre = document.createElement("pre");
        const block = document.createElement("code");
        block.textContent = code.join("\n");
        pre.append(block); container.append(pre); code = null;
      } else code = [];
      continue;
    }
    if (code) { code.push(line); continue; }
    if (!line.trim()) { flushParagraph(); closeList(); continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const quote = line.match(/^>\s?(.*)$/);
    const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (heading) {
      flushParagraph(); closeList();
      const h = document.createElement("h" + heading[1].length);
      appendInlineMarkdown(h, heading[2]); container.append(h);
    } else if (quote) {
      flushParagraph(); closeList();
      const q = document.createElement("blockquote");
      appendInlineMarkdown(q, quote[1]); container.append(q);
    } else if (bullet || ordered) {
      flushParagraph();
      const type = bullet ? "ul" : "ol";
      if (!list || list.tagName.toLowerCase() !== type) {
        closeList(); list = document.createElement(type); container.append(list);
      }
      const li = document.createElement("li");
      appendInlineMarkdown(li, (bullet || ordered)[1]); list.append(li);
    } else {
      closeList(); paragraph.push(line);
    }
  }
  if (code) {
    const pre = document.createElement("pre");
    const block = document.createElement("code");
    block.textContent = code.join("\n");
    pre.append(block); container.append(pre);
  }
  flushParagraph();
}
function addMessage(role,content){
  const wrap=document.createElement("div"); wrap.className="message "+role;
  const label=document.createElement("div"); label.className="message-label"; label.textContent=role==="user"?"YOU":"COSMIC AI";
  const body=document.createElement("div"); body.className="message-content";
  if(role==="assistant") renderMarkdown(body,content); else body.textContent=content;
  wrap.append(label,body); $("messages").append(wrap); $("messages").classList.add("visible"); $("welcome").style.display="none"; $("messages").scrollTop=$("messages").scrollHeight;
}
function saveConversation(){
  if(!state.messages.length)return;
  const first=state.messages.find(m=>m.role==="user")?.content||"Percakapan baru";
  if(!state.activeConversationId) state.activeConversationId=String(Date.now());
  const existing=state.conversations.find(c=>c.id===state.activeConversationId);
  const item={id:state.activeConversationId,title:first.slice(0,70),messages:state.messages.slice(),updated:new Date().toISOString()};
  if(existing) Object.assign(existing,item);
  else state.conversations.unshift(item);
  state.conversations.sort((a,b)=>new Date(b.updated)-new Date(a.updated));
  state.conversations=state.conversations.slice(0,100);
  persist();
}
function migrateHistory(){
  const groups=new Map();
  for(const item of state.conversations){
    const messages=Array.isArray(item.messages)?item.messages:[];
    if(!messages.length)continue;
    // Previous faulty versions created one entry per prompt. Merge entries
    // that contain the same progressively-growing conversation transcript.
    const firstUser=messages.find(m=>m.role==="user")?.content||item.title||"Percakapan";
    const key=JSON.stringify(messages.filter(m=>m.role==="user").slice(0,1).map(m=>m.content));
    const existing=groups.get(key);
    if(!existing || messages.length>existing.messages.length){
      groups.set(key,{id:existing?.id||String(item.id).replace(/-\\d+$/,""),title:firstUser.slice(0,70),messages,updated:item.updated||new Date().toISOString()});
    }
  }
  state.conversations=Array.from(groups.values()).sort((a,b)=>new Date(b.updated)-new Date(a.updated)).slice(0,100);
  persist();
}
migrateHistory();
async function loadModels(){
  $("modelStatus").textContent="Memuat model…";
  if(!invoke){$("modelStatus").textContent="Runtime Tauri tidak tersedia.";return;}
  try{
    const rows=await invoke("get_models");
    state.models=rows||[];
    $("modelStatus").textContent=state.models.length+" combo tersedia";
    if(!state.models.some(m => m.id === state.model)) state.model=state.models[0]?.id||"";
    $("selectedModel").textContent=selectedModelName();
    renderModels();
  }catch(e){$("modelStatus").textContent=String(e);toast("Gagal memuat model");}
}
function renderModels(){
  const grid=$("modelGrid"); if(!grid)return; grid.innerHTML="";
  if(!state.models.length){grid.innerHTML='<div class="empty-state"><h2>Model belum tersedia</h2><p>Belum ada model kompatibel yang dikirim oleh backend.</p></div>';return;}
  state.models.forEach(m=>{const card=document.createElement("div");card.className="model-card"+(state.model===m.id?" selected":"");const name=document.createElement("strong");name.textContent=m.name;const id=document.createElement("small");id.textContent=m.id;const tag=document.createElement("span");tag.className="model-tag";tag.textContent=state.model===m.id?"SEDANG DIGUNAKAN":"TERSEDIA";const btn=document.createElement("button");btn.className="soft-button";btn.textContent=state.model===m.id?"Model aktif":"Gunakan model";btn.disabled=state.model===m.id;btn.onclick=()=>{state.model=m.id;$("selectedModel").textContent=selectedModelName();renderModels();toast("Model dipilih");};card.append(tag,name,id,btn);grid.append(card);});
}
function renderHistory(){
  const list=$("historyList");list.innerHTML="";
  if(!state.conversations.length){list.innerHTML='<div class="empty-state"><h2>Belum ada percakapan</h2><p>Mulai chat pertamamu bersama Cosmic Ai.</p></div>';return;}
  state.conversations.forEach(c=>{const b=document.createElement("button");b.className="history-card";const left=document.createElement("div");const title=document.createElement("strong");title.textContent=c.title;const meta=document.createElement("small");meta.textContent=new Date(c.updated).toLocaleString("id-ID");left.append(title,meta);const arrow=document.createElement("span");arrow.textContent="↗";b.append(left,arrow);b.onclick=()=>{state.activeConversationId=c.id;state.messages=c.messages.slice();$("messages").innerHTML="";state.messages.forEach(m=>addMessage(m.role,m.content));setPage("chat");};list.append(b);});
}
async function sendMessage(){
  const input=$("promptInput"), text=input.value.trim(); if(!text||state.busy)return;
  if(!state.model){toast("Pilih model AI terlebih dahulu");setPage("models");return;}
  state.busy=true;$("sendBtn").disabled=true;$("sendBtn").textContent="…";input.value="";
  state.messages.push({role:"user",content:text});addMessage("user",text);
  const pending=document.createElement("div");pending.className="message assistant";pending.textContent="Cosmic Ai sedang berpikir…";$("messages").append(pending);
  try{
    const answer=await invoke("send_chat",{model:state.model,messages:state.messages,temperature:Number($("temperature").value)});
    pending.remove();state.messages.push({role:"assistant",content:answer});addMessage("assistant",answer);saveConversation();
  }catch(e){pending.remove();const err="Maaf, terjadi kesalahan: "+String(e);state.messages.push({role:"assistant",content:err});addMessage("assistant",err);toast("Permintaan gagal");}
  finally{state.busy=false;$("sendBtn").disabled=false;$("sendBtn").textContent="↑";input.focus();}
}

$("newChat").onclick=newChat;$("menuBtn").onclick=openSidebar;$("closeSidebar").onclick=closeSidebar;$("scrim").onclick=closeSidebar;
document.querySelectorAll(".nav-item").forEach(b=>b.onclick=()=>setPage(b.dataset.page));
document.querySelectorAll(".suggestion").forEach(b=>b.onclick=()=>{$("promptInput").value=b.dataset.prompt;sendMessage();});
$("sendBtn").onclick=sendMessage;
$("promptInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendMessage();}});
$("promptInput").addEventListener("input",e=>{e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,140)+"px";});
$("modelPicker").onclick=()=>setPage("models");$("refreshModels").onclick=loadModels;
$("saveSettings").onclick=()=>{localStorage.setItem("cosmic_settings",JSON.stringify({temperature:Number($("temperature").value)}));$("settingsFeedback").textContent="Pengaturan tersimpan di perangkat ini.";toast("Pengaturan disimpan");};
$("temperature").oninput=()=>{$("tempValue").textContent=Number($("temperature").value).toFixed(1);};
$("clearData").onclick=()=>{if(confirm("Hapus semua percakapan dan pengaturan lokal?")){localStorage.removeItem("cosmic_conversations");localStorage.removeItem("cosmic_settings");state.conversations=[];state.messages=[];newChat();$("settingsFeedback").textContent="Data lokal telah dihapus.";toast("Data lokal dihapus");}};
$("themeBtn").onclick=()=>toast("Cosmic Ai menggunakan tema Monochrome Glass.");
$("upgradeBtn").onclick=()=>toast("Cosmic Pro akan hadir pada pembaruan berikutnya.");
$("attachBtn").onclick=()=>toast("Lampiran akan ditambahkan pada tahap berikutnya.");
if(invoke){invoke("app_info").then(info=>$("appVersion").textContent="Versi "+info.version).catch(()=>{});loadModels();}
