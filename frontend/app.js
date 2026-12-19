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
  $("pageTitle").innerHTML = ({chat:"Chat AI",agents:"AI Agent Team",models:"Model AI",integrations:"Plugins & MCPs",history:"Riwayat Chat",settings:"Pengaturan"})[page] + ' <span>/</span> Cosmic Ai';
  closeSidebar();
  if(page==="history") renderHistory();
  if(page==="models") renderModels();
  if(page==="integrations") { if(window.CosmicMCP) window.CosmicMCP.render(); else renderMcpServers(); }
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
      groups.set(key,{id:existing?.id||String(item.id).replace(/-\d+$/,""),title:firstUser.slice(0,70),messages,updated:item.updated||new Date().toISOString()});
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
    pending.remove();state.messages.push({role:"assistant",content:answer});addMessage("assistant",answer,state.messages.length-1);saveConversation();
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


// === Cosmic Ai improvements: chat actions, attachments, settings and history ===
const pendingFiles = [];
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PDF_BYTES = 12 * 1024 * 1024;
function safeTextContent(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.filter(p => p.type === "text").map(p => p.text || "").join("\n");
  return String(content ?? "");
}
function renderMessageContent(body, content) {
  if (typeof content === "string") { renderMarkdown(body, content); return; }
  if (!Array.isArray(content)) { body.textContent = String(content ?? ""); return; }
  content.forEach(part => {
    if (part.type === "text") {
      const block = document.createElement("div");
      renderMarkdown(block, part.text || "");
      body.append(block);
    } else if (part.type === "image_url" && part.image_url?.url) {
      const img = document.createElement("img");
      img.className = "message-image";
      img.src = part.image_url.url;
      img.alt = "Lampiran gambar";
      body.append(img);
    }
  });
}
function addMessage(role, content, messageIndex = -1) {
  const wrap = document.createElement("div");
  wrap.className = "message " + role;
  const label = document.createElement("div");
  label.className = "message-label";
  label.textContent = role === "user" ? "YOU" : "COSMIC AI";
  const body = document.createElement("div");
  body.className = "message-content";
  renderMessageContent(body, content);
  wrap.append(label, body);
  if (role === "assistant" || role === "user") {
    const actions = document.createElement("div");
    actions.className = "message-actions";
    const copy = document.createElement("button");
    copy.type = "button"; copy.textContent = "Salin"; copy.onclick = () => {
      navigator.clipboard?.writeText(safeTextContent(content)).then(() => toast("Pesan disalin")).catch(() => toast("Tidak dapat menyalin pesan"));
    };
    actions.append(copy);
    if (role === "assistant") {
      const regen = document.createElement("button");
      regen.type = "button"; regen.textContent = "Buat ulang"; regen.onclick = regenerateLastAnswer;
      actions.append(regen);
    } else {
      const edit = document.createElement("button");
      edit.type = "button"; edit.textContent = "Edit"; edit.onclick = () => editUserMessage(messageIndex >= 0 ? messageIndex : state.messages.findIndex(m => m.role === role && m.content === content));
      actions.append(edit);
    }
    wrap.append(actions);
  }
  const messageRef = { role, content };
  $("messages").append(wrap);
  $("messages").classList.add("visible");
  $("welcome").style.display = "none";
  $("messages").scrollTop = $("messages").scrollHeight;
}
function renderAllMessages() {
  $("messages").innerHTML = "";
  state.messages.forEach((m, index) => addMessage(m.role, m.content, index));
  $("messages").classList.toggle("visible", state.messages.length > 0);
  $("welcome").style.display = state.messages.length ? "none" : "block";
}
function persist() {
  const safe = state.conversations.map(c => ({
    ...c,
    messages: (c.messages || []).map(m => ({
      role: m.role,
      content: Array.isArray(m.content)
        ? m.content.filter(p => p.type === "text").map(p => p.text || "").join("\n") + (m.content.some(p => p.type === "image_url") ? "\n[Gambar terlampir pada sesi asli]" : "")
        : m.content
    }))
  }));
  localStorage.setItem("cosmic_conversations", JSON.stringify(safe));
}
function saveConversation() {
  if (!state.messages.length) return;
  const first = safeTextContent(state.messages.find(m => m.role === "user")?.content) || "Percakapan baru";
  if (!state.activeConversationId) state.activeConversationId = String(Date.now());
  const existing = state.conversations.find(c => c.id === state.activeConversationId);
  const item = { id: state.activeConversationId, title: first.slice(0, 70), messages: state.messages.slice(), updated: new Date().toISOString() };
  if (existing) Object.assign(existing, item); else state.conversations.unshift(item);
  state.conversations.sort((a,b) => new Date(b.updated)-new Date(a.updated));
  state.conversations = state.conversations.slice(0,100);
  persist();
}
function renderHistory() {
  const list = $("historyList");
  const query = ($("historySearch")?.value || "").trim().toLowerCase();
  list.innerHTML = "";
  const matches = state.conversations.filter(c => (c.title || "").toLowerCase().includes(query));
  if (!matches.length) {
    list.innerHTML = '<div class="empty-state"><h2>' + (query ? "Tidak ditemukan" : "Belum ada percakapan") + '</h2><p>' + (query ? "Coba kata kunci lain." : "Mulai chat pertamamu bersama Cosmic Ai.") + '</p></div>';
    return;
  }
  matches.forEach(c => {
    const row = document.createElement("div"); row.className = "history-row";
    const open = document.createElement("button"); open.className = "history-card";
    const left = document.createElement("div");
    const title = document.createElement("strong"); title.textContent = c.title;
    const meta = document.createElement("small"); meta.textContent = new Date(c.updated).toLocaleString("id-ID");
    left.append(title,meta); const arrow=document.createElement("span"); arrow.textContent="↗"; open.append(left,arrow);
    open.onclick=()=>{state.activeConversationId=c.id;state.messages=(c.messages||[]).slice();renderAllMessages();setPage("chat");};
    const del=document.createElement("button");del.className="history-delete";del.type="button";del.textContent="Hapus";
    del.onclick=()=>{if(confirm("Hapus percakapan ini?")){state.conversations=state.conversations.filter(x=>x.id!==c.id);persist();renderHistory();}};
    row.append(open,del);list.append(row);
  });
}
function renderAttachmentTray() {
  const tray = $("attachmentTray"); tray.innerHTML = "";
  pendingFiles.forEach((file, index) => {
    const item=document.createElement("div");item.className="attachment-chip";
    if(file.kind==="image"){const img=document.createElement("img");img.src=file.data;img.alt=file.name;item.append(img);}
    const name=document.createElement("span");name.textContent=file.name;item.append(name);
    const remove=document.createElement("button");remove.type="button";remove.textContent="×";remove.setAttribute("aria-label","Hapus lampiran");
    remove.onclick=()=>{pendingFiles.splice(index,1);renderAttachmentTray();};item.append(remove);tray.append(item);
  });
}
function readAsDataURL(file) {
  return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(file);});
}
async function extractPdfText(file) {
  if (!window.pdfjsLib) throw new Error("Pembaca PDF belum tersedia. Periksa koneksi internet lalu coba lagi.");
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const bytes=await file.arrayBuffer();
  const pdf=await pdfjsLib.getDocument({data:bytes}).promise;
  const pages=[];
  for(let i=1;i<=Math.min(pdf.numPages,40);i++){
    const page=await pdf.getPage(i);const text=await page.getTextContent();
    pages.push(text.items.map(x=>x.str).join(" "));
  }
  return pages.join("\n").slice(0,50000);
}
async function compressImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas.toDataURL("image/jpeg", 0.78);
}
async function handleFiles(files) {
  for(const file of Array.from(files)){
    try{
      if(file.type.startsWith("image/")){
        if(file.size>MAX_IMAGE_BYTES){toast("Gambar maksimal 5 MB");continue;}
        if(pendingFiles.filter(x=>x.kind==="image").length>=3){toast("Maksimal 3 gambar per pesan");break;}
        const data=await compressImage(file);
        pendingFiles.push({kind:"image",name:file.name,data});
      }else if(file.type==="application/pdf"||file.name.toLowerCase().endsWith(".pdf")){
        if(file.size>MAX_PDF_BYTES){toast("PDF maksimal 12 MB");continue;}
        const text=await extractPdfText(file);
        if(!text.trim()){toast("PDF tidak memiliki teks yang bisa diekstrak");continue;}
        pendingFiles.push({kind:"pdf",name:file.name,text});
      }else toast("Format file belum didukung");
    }catch(e){toast("Gagal membaca "+file.name+": "+String(e.message||e));}
  }
  renderAttachmentTray();
  $("fileInput").value="";
}
async function sendMessage() {
  const input=$("promptInput"), text=input.value.trim();
  if((!text&&!pendingFiles.length)||state.busy)return;
  if(!state.model){toast("Pilih Combo terlebih dahulu");setPage("models");return;}
  let prompt=text;
  const pdfs=pendingFiles.filter(f=>f.kind==="pdf");
  if(pdfs.length) prompt += (prompt?"\n\n":"") + pdfs.map(f=>"Isi dokumen PDF ("+f.name+"):\n"+f.text).join("\n\n");
  const imageParts=pendingFiles.filter(f=>f.kind==="image").map(f=>({type:"image_url",image_url:{url:f.data}}));
  const content=imageParts.length?[{type:"text",text:prompt||"Tolong analisis gambar ini."},...imageParts]:(prompt||"Tolong analisis lampiran ini.");
  const displayContent=imageParts.length?[{type:"text",text:prompt||"Tolong analisis gambar ini."},...imageParts]:content;
  state.busy=true;$("sendBtn").disabled=true;$("sendBtn").textContent="…";
  state.messages.push({role:"user",content});
  input.value="";input.style.height="auto";pendingFiles.length=0;renderAttachmentTray();addMessage("user",displayContent,state.messages.length-1);
  const pending=document.createElement("div");pending.className="message assistant typing-indicator";pending.textContent="Cosmic Ai sedang berpikir…";$("messages").append(pending);
  try{
    const answer=await runAssistantWithMcp();
    pending.remove();state.messages.push({role:"assistant",content:answer});addMessage("assistant",answer);saveConversation();
  }catch(e){
    pending.remove();state.messages.pop();input.value=text;input.style.height="auto";const err="Pengiriman gagal: "+String(e?.message||e);addMessage("assistant",err);toast("Chat gagal dikirim — pesan dikembalikan ke kolom input");
  }finally{state.busy=false;$("sendBtn").disabled=false;$("sendBtn").textContent="↑";input.focus();}
}
async function regenerateLastAnswer() {
  if(state.busy)return;
  if(state.messages[state.messages.length-1]?.role==="assistant")state.messages.pop();
  if(!state.messages.length || state.messages[state.messages.length-1]?.role!=="user"){toast("Tidak ada pesan untuk dibuat ulang");return;}
  renderAllMessages();state.busy=true;$("sendBtn").disabled=true;$("sendBtn").textContent="…";
  const pending=document.createElement("div");pending.className="message assistant typing-indicator";pending.textContent="Membuat ulang jawaban…";$("messages").append(pending);
  try{const answer=await invoke("send_chat",{model:state.model,messages:state.messages,temperature:Number($("temperature").value)});pending.remove();state.messages.push({role:"assistant",content:answer});addMessage("assistant",answer);saveConversation();}
  catch(e){pending.remove();toast("Gagal membuat ulang: "+String(e));}
  finally{state.busy=false;$("sendBtn").disabled=false;$("sendBtn").textContent="↑";}
}
function editUserMessage(index) {
  const message=state.messages[index];if(!message||message.role!=="user")return;
  const edited=window.prompt("Edit pesan:",safeTextContent(message.content));if(edited===null)return;
  if(!edited.trim()){toast("Pesan tidak boleh kosong");return;}
  state.messages.splice(index);renderAllMessages();$("promptInput").value=edited.trim();$("promptInput").focus();
}
function applySettings() {
  const current={...settings,temperature:Number($("temperature").value),fontSize:Number($("fontSize").value),lightTheme:$("lightTheme").checked,enterToSend:$("enterToSend").checked};
  localStorage.setItem("cosmic_settings",JSON.stringify(current));
  document.body.classList.toggle("light-theme",current.lightTheme);
  document.documentElement.style.setProperty("--chat-font-size",current.fontSize+"px");
  $("settingsFeedback").textContent="Pengaturan tersimpan di perangkat ini.";
  toast("Pengaturan disimpan");
}
$("attachBtn").onclick=()=>$("fileInput").click();
$("fileInput").onchange=e=>handleFiles(e.target.files);
$("historySearch").oninput=renderHistory;
$("micBtn").onclick=()=>{
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){toast("Dikte suara belum didukung WebView perangkat ini");return;}
  const rec=new Recognition();rec.lang="id-ID";rec.interimResults=true;rec.continuous=false;
  $("micBtn").classList.add("recording");rec.onresult=e=>{$("promptInput").value=Array.from(e.results).map(r=>r[0].transcript).join(" ");$("promptInput").dispatchEvent(new Event("input"));};
  rec.onerror=()=>toast("Dikte suara tidak dapat dimulai");
  rec.onend=()=>$("micBtn").classList.remove("recording");
  try{rec.start();}catch(e){$("micBtn").classList.remove("recording");toast("Mikrofon tidak tersedia");}
};
$("temperature").oninput=()=>{$("tempValue").textContent=Number($("temperature").value).toFixed(1);};
$("fontSize").oninput=()=>{$("fontValue").textContent=$("fontSize").value+" px";};
$("saveSettings").onclick=applySettings;
$("themeBtn").onclick=()=>{$("lightTheme").checked=!$("lightTheme").checked;applySettings();};
$("exportData").onclick=()=>{
  const blob=new Blob([JSON.stringify(state.conversations,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="cosmic-ai-history.json";a.click();URL.revokeObjectURL(url);toast("Riwayat diekspor");
};
const savedSettings=JSON.parse(localStorage.getItem("cosmic_settings")||"{}");
$("fontSize").value=savedSettings.fontSize??13;$("fontValue").textContent=$("fontSize").value+" px";
$("lightTheme").checked=!!savedSettings.lightTheme;$("enterToSend").checked=savedSettings.enterToSend!==false;
document.body.classList.toggle("light-theme",!!savedSettings.lightTheme);
document.documentElement.style.setProperty("--chat-font-size",(savedSettings.fontSize??13)+"px");
if(state.model==="")state.model=localStorage.getItem("cosmic_selected_model")||"";
const originalModelRender=renderModels;
renderModels=function(){
  originalModelRender();
  $("selectedModel").textContent=selectedModelName();
  $("modelGrid").querySelectorAll(".model-card").forEach(card=>{
    const title=card.querySelector("strong")?.textContent||"";
    const item=state.models.find(m=>m.name===title);
    if(item)card.querySelector("button").onclick=()=>{state.model=item.id;localStorage.setItem("cosmic_selected_model",item.id);$("selectedModel").textContent=selectedModelName();renderModels();toast("Combo dipilih");};
  });
};
const originalLoadModels=loadModels;
loadModels=async function(){await originalLoadModels();if(state.model){localStorage.setItem("cosmic_selected_model",state.model);}};
$("promptInput").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&!e.shiftKey&&!$("enterToSend").checked){e.stopImmediatePropagation();}
},true);


// === Plugins & MCP server manager (local configuration) ===
const MCP_STORAGE_KEY = "cosmic_mcp_servers";
function getMcpServers(){try{return JSON.parse(localStorage.getItem(MCP_STORAGE_KEY)||"[]");}catch{return [];}}
function renderMcpServers(){
  const list=$("mcpList");if(!list)return;
  const servers=getMcpServers();$("mcpCount").textContent=servers.length+" SERVER";list.replaceChildren();
  if(!servers.length){list.innerHTML='<div class="empty-state"><h2>Belum ada MCP server</h2><p>Tambahkan endpoint MCP untuk menyimpannya di perangkat ini.</p></div>';return;}
  servers.forEach((server,index)=>{
    const row=document.createElement("div");row.className="mcp-row";
    const info=document.createElement("div");info.className="mcp-info";
    const name=document.createElement("strong");name.textContent=server.name;
    const url=document.createElement("small");url.textContent=server.url;
    const status=document.createElement("span");status.className="integration-state";status.textContent="Tersimpan · belum terhubung";
    info.append(name,url,status);
    const remove=document.createElement("button");remove.type="button";remove.className="history-delete";remove.textContent="Hapus";
    remove.onclick=()=>{const rows=getMcpServers();rows.splice(index,1);localStorage.setItem(MCP_STORAGE_KEY,JSON.stringify(rows));renderMcpServers();toast("MCP server dihapus");};
    row.append(info,remove);list.append(row);
  });
}
$("mcpForm")?.addEventListener("submit",e=>{
  e.preventDefault();const name=$("mcpName").value.trim(),url=$("mcpUrl").value.trim();
  if(!name||!url)return;
  const rows=getMcpServers();if(rows.some(x=>x.url===url)){toast("Endpoint MCP tersebut sudah tersimpan");return;}
  rows.push({name,url,addedAt:new Date().toISOString()});localStorage.setItem(MCP_STORAGE_KEY,JSON.stringify(rows));
  $("mcpName").value="";$("mcpUrl").value="";renderMcpServers();toast("MCP server disimpan di perangkat");
});

async function runAssistantWithMcp() {
  const connected=window.CosmicMCP?.getConnectedServers?.()||[];
  const tokenFor=id=>window.CosmicMCP?.getToken?.(id)||'';
  const toolMap=new Map(); const definitions=[];
  for(const server of connected){
    try { const tools=await invoke('mcp_list_tools',{url:server.url,authToken:tokenFor(server.id)});
      for(const tool of tools){ const safe=('mcp'+server.id.replaceAll('-','')+'_'+tool.name).replaceAll(' ','_').slice(0,64);
        definitions.push({type:'function',function:{name:safe,description:String(tool.description||('MCP tool from '+server.name)).slice(0,900),parameters:tool.inputSchema||{type:'object',properties:{}}}});
        toolMap.set(safe,{server,tool});
      }
    } catch(error) { console.warn('MCP server unavailable',server.name,error); }
  }
  for(let turn=0;turn<5;turn++){
    let response;
    try { response=await invoke('send_chat',{model:state.model,messages:state.messages,temperature:Number($('temperature').value),tools:definitions.length?definitions:null}); }
    catch(error){ if(definitions.length&&turn===0) response=await invoke('send_chat',{model:state.model,messages:state.messages,temperature:Number($('temperature').value),tools:null}); else throw error; }
    const message=response?.choices?.[0]?.message; if(!message)throw new Error('Respons AI tidak valid.');
    if(!Array.isArray(message.tool_calls)||!message.tool_calls.length)return safeTextContent(message.content);
    state.messages.push(message);
    for(const call of message.tool_calls){
      const fn=call.function||{},target=toolMap.get(fn.name);
      if(!target){state.messages.push({role:'tool',tool_call_id:call.id,content:'Tool tidak dikenal.'});continue;}
      let args={};try{args=JSON.parse(fn.arguments||'{}');}catch{throw new Error('Argumen tool bukan JSON valid.');}
      const approved=confirm('Izinkan AI menjalankan MCP tool? Server: '+target.server.name+' | Tool: '+target.tool.name+' | Argumen: '+JSON.stringify(args));
      if(!approved){state.messages.push({role:'tool',tool_call_id:call.id,content:'Tindakan ditolak pengguna.'});continue;}
      try{const result=await invoke('mcp_call_tool',{args:{url:target.server.url,authToken:tokenFor(target.server.id),toolName:target.tool.name,arguments:args}});state.messages.push({role:'tool',tool_call_id:call.id,content:JSON.stringify(result)});}
      catch(error){state.messages.push({role:'tool',tool_call_id:call.id,content:'MCP tool error: '+String(error)});}
    }
  }
  throw new Error('Batas pemanggilan MCP tercapai.');
}
