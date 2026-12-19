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
      const oauth=document.createElement("button");oauth.className="soft-button";oauth.textContent="OAuth 2.1";
      oauth.onclick=async()=>{try{
        const clientId=prompt("OAuth Client ID dari penyedia MCP:");if(!clientId)return;
        const redirectUri=prompt("Redirect URI yang sudah didaftarkan pada OAuth server:");if(!redirectUri)return;
        const metadata=await window.__TAURI__.core.invoke("mcp_oauth_metadata",{url:row.url});
        const auth=metadata.authorization_server;const endpoint=auth.authorization_endpoint;const tokenEndpoint=auth.token_endpoint;
        if(!endpoint||!tokenEndpoint)throw new Error("Metadata OAuth tidak memiliki endpoint authorization/token.");
        const random=length=>{const bytes=crypto.getRandomValues(new Uint8Array(length));return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");};
        const verifier=random(48),state=random(24);
        const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(verifier));
        const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
        const authUrl=new URL(endpoint);authUrl.searchParams.set("response_type","code");authUrl.searchParams.set("client_id",clientId);authUrl.searchParams.set("redirect_uri",redirectUri);authUrl.searchParams.set("code_challenge",challenge);authUrl.searchParams.set("code_challenge_method","S256");authUrl.searchParams.set("state",state);
        const resource=metadata.protected_resource.resource;if(resource)authUrl.searchParams.set("resource",resource);
        const scopes=auth.scopes_supported;if(Array.isArray(scopes)&&scopes.length)authUrl.searchParams.set("scope",scopes.slice(0,8).join(" "));
        window.open(authUrl.toString(),"_blank");
        const callback=prompt("Setelah login, salin URL callback dari browser lalu tempel di sini:");if(!callback)return;
        const returned=new URL(callback);const code=returned.searchParams.get("code");const returnedState=returned.searchParams.get("state");
        if(!code||returnedState!==state)throw new Error("Callback OAuth tidak valid atau state tidak cocok.");
        const token=await window.__TAURI__.core.invoke("mcp_oauth_exchange",{tokenEndpoint,clientId,redirectUri,code,codeVerifier:verifier});
        if(!token.access_token)throw new Error("OAuth tidak mengembalikan access_token.");
        tokens.set(row.id,token.access_token);toast("OAuth 2.1 berhasil untuk "+row.name);render();
      }catch(error){toast("OAuth gagal: "+String(error));}};
      actions.append(connect,oauth,remove);card.append(info,actions);list.append(card);
    });
  }
  document.addEventListener("DOMContentLoaded",()=>{
    el("mcpForm")?.addEventListener("submit",e=>{e.preventDefault();const name=el("mcpName").value.trim(),url=el("mcpUrl").value.trim(),token=el("mcpToken")?.value.trim()||"";if(!name||!url)return;const rows=read();if(rows.some(x=>x.url===url)){toast("Endpoint sudah ditambahkan");return;}const id=crypto.randomUUID();rows.push({id,name,url,connected:false,tools:0});write(rows);if(token)tokens.set(id,token);el("mcpName").value="";el("mcpUrl").value="";if(el("mcpToken"))el("mcpToken").value="";render();toast("Server MCP ditambahkan");});
    document.querySelectorAll("[data-plugin]").forEach(btn=>btn.addEventListener("click",()=>{el("mcpName").value=btn.dataset.plugin;el("mcpUrl").focus();toast("Masukkan URL MCP penyedia "+btn.dataset.plugin);}));
    render();
  });
  window.CosmicMCP={getConnectedServers,getToken,render};
})();