(() => {
  const key = "cosmic_mcp_servers_v2";
  const tokens = new Map();
  const read = () => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } };
  const write = rows => localStorage.setItem(key, JSON.stringify(rows));
  const el = id => document.getElementById(id);
  const toast = msg => { const node=el("toast"); if(node){node.textContent=msg;node.classList.add("show");setTimeout(()=>node.classList.remove("show"),2600);} };
  const getToken = id => tokens.get(id) || "";
  const getConnectedServers = () => read().filter(x => x.connected);
  function render() {
    const list=el("mcpList"); if(!list)return;
    const rows=read(); el("mcpCount").textContent=rows.length+" SERVER"; list.replaceChildren();
    if(!rows.length){list.innerHTML="<div class=\"empty-state\"><h2>Belum ada MCP server</h2><p>Tambahkan endpoint MCP untuk menghubungkan tools.</p></div>";return;}
    rows.forEach(row=>{
      const card=document.createElement("div");card.className="mcp-row";
      const info=document.createElement("div");info.className="mcp-info";
      const name=document.createElement("strong");name.textContent=row.name;
      const url=document.createElement("small");url.textContent=row.url;
      const status=document.createElement("span");status.className="integration-state";status.textContent=row.connected?"Terhubung · "+(row.tools||0)+" tools":"Belum terhubung";
      info.append(name,url,status);
      const actions=document.createElement("div");actions.className="mcp-actions";
      const connect=document.createElement("button");connect.className="soft-button";connect.textContent="Hubungkan / Muat tools";
      connect.onclick=async()=>{try{const tools=await window.__TAURI__.core.invoke("mcp_list_tools",{url:row.url,authToken:getToken(row.id)});const next=read();const item=next.find(x=>x.id===row.id);if(item){item.connected=true;item.tools=tools.length;write(next);}render();toast("MCP terhubung: "+tools.length+" tools");}catch(e){toast("Koneksi MCP gagal: "+String(e));}};
      const remove=document.createElement("button");remove.className="soft-button";remove.textContent="Hapus";remove.onclick=()=>{tokens.delete(row.id);write(read().filter(x=>x.id!==row.id));render();};
      actions.append(connect,remove);card.append(info,actions);list.append(card);
    });
  }
  document.addEventListener("DOMContentLoaded",()=>{
    el("mcpForm")?.addEventListener("submit",e=>{e.preventDefault();const name=el("mcpName").value.trim(),url=el("mcpUrl").value.trim(),token=el("mcpToken")?.value.trim()||"";if(!name||!url)return;const rows=read();if(rows.some(x=>x.url===url)){toast("Endpoint sudah ditambahkan");return;}const id=crypto.randomUUID();rows.push({id,name,url,connected:false,tools:0});write(rows);if(token)tokens.set(id,token);el("mcpName").value="";el("mcpUrl").value="";if(el("mcpToken"))el("mcpToken").value="";render();toast("Server MCP ditambahkan");});
    document.querySelectorAll("[data-plugin]").forEach(btn=>btn.addEventListener("click",()=>{el("mcpName").value=btn.dataset.plugin;el("mcpUrl").focus();toast("Masukkan URL MCP penyedia "+btn.dataset.plugin);}));
    render();
  });
  window.CosmicMCP={getConnectedServers,getToken,render};
})();