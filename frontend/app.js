const invoke = window.__TAURI__?.core?.invoke;
const $ = (id) => document.getElementById(id);

// Keep the app layout synchronized with the actually visible WebView area.
// Android WebView can resize its visual viewport when the soft keyboard opens.
function syncVisibleViewport() {
  const viewport = window.visualViewport;
  const height = viewport?.height || window.innerHeight;
  document.documentElement.style.setProperty("--cosmic-viewport-height", `${Math.round(height)}px`);
}
syncVisibleViewport();
window.addEventListener("resize", syncVisibleViewport, { passive: true });
window.visualViewport?.addEventListener("resize", syncVisibleViewport, { passive: true });
window.visualViewport?.addEventListener("scroll", syncVisibleViewport, { passive: true });
const state = { page: "chat", model: "", models: [], messages: [], conversations: JSON.parse(localStorage.getItem("cosmic_conversations") || "[]"), busy: false };
const settings = JSON.parse(localStorage.getItem("cosmic_settings") || "{}");
$("apiKey").value = settings.apiKey || "";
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
    const rows=await invoke("get_models",{apiKey:$("apiKey").value.trim()});
    state.models=rows||[];
    $("modelStatus").textContent=state.models.length+" model tersedia";
    if(!state.model && state.models.length) state.model=state.models.find(m=>/free/i.test(m.id))?.id||state.models[0].id;
    $("selectedModel").textContent=state.model||"Pilih model";
    renderModels();
  }catch(e){$("modelStatus").textContent=String(e);toast("Gagal memuat model");}
}
function renderModels(){
  const grid=$("modelGrid"); if(!grid)return; grid.innerHTML="";
  if(!state.models.length){grid.innerHTML='<div class="empty-state"><h2>Belum ada model</h2><p>Masukkan API key pada Pengaturan, lalu muat ulang model.</p></div>';return;}
  state.models.forEach(m=>{const card=document.createElement("div");card.className="model-card";const name=document.createElement("strong");name.textContent=m.name;const id=document.createElement("small");id.textContent=m.id;const btn=document.createElement("button");btn.className="soft-button";btn.textContent=state.model===m.id?"Model aktif":"Gunakan model";btn.onclick=()=>{state.model=m.id;$("selectedModel").textContent=m.id;renderModels();toast("Model dipilih");};card.append(name,id,btn);grid.append(card);});
}
function renderHistory(){
  const list=$("historyList");list.innerHTML="";
  if(!state.conversations.length){list.innerHTML='<div class="empty-state"><h2>Belum ada percakapan</h2><p>Mulai chat pertamamu bersama Cosmic Ai.</p></div>';return;}
  state.conversations.forEach(c=>{const b=document.createElement("button");b.className="history-card";const left=document.createElement("div");const title=document.createElement("strong");title.textContent=c.title;const meta=document.createElement("small");meta.textContent=new Date(c.updated).toLocaleString("id-ID");left.append(title,meta);const arrow=document.createElement("span");arrow.textContent="↗";b.append(left,arrow);b.onclick=()=>{state.messages=c.messages.slice();$("messages").innerHTML="";state.messages.forEach(m=>addMessage(m.role,m.content));setPage("chat");};list.append(b);});
}
async function sendMessage(){
  const input=$("promptInput"), text=input.value.trim(); if(!text||state.busy)return;
  if(!state.model){toast("Pilih model AI terlebih dahulu");setPage("models");return;}
  if(!$("apiKey").value.trim()){toast("Tambahkan API key di Pengaturan");setPage("settings");return;}
  state.busy=true;$("sendBtn").disabled=true;$("sendBtn").textContent="…";input.value="";
  state.messages.push({role:"user",content:text});addMessage("user",text);
  const pending=document.createElement("div");pending.className="message assistant";pending.textContent="Cosmic Ai sedang berpikir…";$("messages").append(pending);
  try{
    const answer=await invoke("send_chat",{apiKey:$("apiKey").value.trim(),model:state.model,messages:state.messages,temperature:Number($("temperature").value)});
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
$("saveSettings").onclick=()=>{localStorage.setItem("cosmic_settings",JSON.stringify({apiKey:$("apiKey").value.trim(),temperature:Number($("temperature").value)}));$("settingsFeedback").textContent="Pengaturan tersimpan di perangkat ini.";toast("Pengaturan disimpan");};
$("temperature").oninput=()=>{$("tempValue").textContent=Number($("temperature").value).toFixed(1);};
$("clearData").onclick=()=>{if(confirm("Hapus semua percakapan dan pengaturan lokal?")){localStorage.removeItem("cosmic_conversations");localStorage.removeItem("cosmic_settings");state.conversations=[];state.messages=[];$("apiKey").value="";newChat();$("settingsFeedback").textContent="Data lokal telah dihapus.";toast("Data lokal dihapus");}};
$("themeBtn").onclick=()=>toast("Cosmic Ai menggunakan tema Monochrome Glass.");
$("upgradeBtn").onclick=()=>toast("Cosmic Pro akan hadir pada pembaruan berikutnya.");
$("attachBtn").onclick=()=>toast("Lampiran akan ditambahkan pada tahap berikutnya.");
if(invoke){invoke("app_info").then(info=>$("appVersion").textContent="Versi "+info.version).catch(()=>{});}
if(settings.apiKey) loadModels();
