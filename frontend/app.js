const invoke = window.__TAURI__?.core?.invoke;
const $ = (id) => document.getElementById(id);
const AVAILABLE_MODEL_IDS = new Set(["orcarouter/free","deepseek/deepseek-v4-flash-free","deepseek/deepseek-v4.1-flash-free","z-ai/glm-5.3-flash-free"]);
const state = { page: "chat", model: "", models: [], messages: [], conversations: JSON.parse(localStorage.getItem("cosmic_conversations") || "[]"), busy: false };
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
function newChat(){ state.messages=[]; $("messages").innerHTML=""; $("messages").classList.remove("visible"); $("welcome").style.display="block"; setPage("chat"); $("promptInput").focus(); }
function addMessage(role,content){ const wrap=document.createElement("div"); wrap.className="message "+role; const label=document.createElement("div"); label.className="message-label"; label.textContent=role==="user"?"YOU":"COSMIC AI"; const body=document.createElement("div"); body.textContent=content; wrap.append(label,body); $("messages").append(wrap); $("messages").classList.add("visible"); $("welcome").style.display="none"; $("messages").scrollTop=$("messages").scrollHeight; }
function saveConversation(){
  if(!state.messages.length)return;
  const first=state.messages.find(m=>m.role==="user")?.content||"Percakapan baru";
  const item={id:Date.now(),title:first.slice(0,55),messages:state.messages,updated:new Date().toISOString()};
  state.conversations.unshift(item); state.conversations=state.conversations.slice(0,100); persist();
}
async function loadModels(){
  $("modelStatus").textContent="Memuat model…";
  if(!invoke){$("modelStatus").textContent="Runtime Tauri tidak tersedia.";return;}
  try{
    const rows=await invoke("get_models");
    state.models=(rows||[]).filter(m => AVAILABLE_MODEL_IDS.has(m.id));
    $("modelStatus").textContent=state.models.length+" model kompatibel tersedia";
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
  state.conversations.forEach(c=>{const b=document.createElement("button");b.className="history-card";const left=document.createElement("div");const title=document.createElement("strong");title.textContent=c.title;const meta=document.createElement("small");meta.textContent=new Date(c.updated).toLocaleString("id-ID");left.append(title,meta);const arrow=document.createElement("span");arrow.textContent="↗";b.append(left,arrow);b.onclick=()=>{state.messages=c.messages.slice();$("messages").innerHTML="";state.messages.forEach(m=>addMessage(m.role,m.content));setPage("chat");};list.append(b);});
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
