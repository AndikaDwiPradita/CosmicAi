use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const API_BASE: &str = "https://cosmic-ai-backend-api-production.up.railway.app/v1";
const GATEWAY_TOKEN: &str = "cosmic-app-2026";

#[derive(Debug, Deserialize, Serialize)]
struct ChatMessage {
    role: String,
    content: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    tool_calls: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tool_call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    name: Option<String>,
}

#[derive(Debug, Serialize)]
struct ModelItem {
    id: String,
    name: String,
}

fn api_error(status: reqwest::StatusCode, body: &str) -> String {
    let detail = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v.get("error").cloned())
        .map(|v| v.to_string())
        .unwrap_or_else(|| body.chars().take(400).collect());
    format!("API mengembalikan HTTP {}: {}", status.as_u16(), detail)
}

#[tauri::command]
async fn get_models() -> Result<Vec<ModelItem>, String> {
    let client = reqwest::Client::new();
    let request = client.get(format!("{API_BASE}/models")).bearer_auth(GATEWAY_TOKEN);

    let response = request.send().await.map_err(|e| format!("Tidak dapat menghubungi server model: {e}"))?;
    let status = response.status();
    let body = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(api_error(status, &body));
    }

    let value: Value = serde_json::from_str(&body).map_err(|e| format!("Format daftar model tidak valid: {e}"))?;
    let rows = value.get("data").and_then(Value::as_array)
        .or_else(|| value.get("models").and_then(Value::as_array))
        .ok_or_else(|| "Server tidak mengirim daftar model.".to_string())?;

    // 9Router menandai model Combo dengan owned_by = "combo".
    // Ambil Combo saja; model provider individual sengaja tidak ditampilkan.
    let models: Vec<ModelItem> = rows.iter().filter_map(|item| {
        let owner = item.get("owned_by").and_then(Value::as_str)?;
        if owner != "combo" {
            return None;
        }
        let id = item.get("id")?.as_str()?.to_string();
        let name = item.get("name").and_then(Value::as_str).unwrap_or(&id).to_string();
        Some(ModelItem { id, name })
    }).collect();

    Ok(models)
}

#[tauri::command]
async fn send_chat(model: String, messages: Vec<ChatMessage>, temperature: f32, tools: Option<Value>) -> Result<Value, String> {
    if model.trim().is_empty() {
        return Err("Pilih model AI terlebih dahulu.".into());
    }
    if messages.is_empty() {
        return Err("Pesan tidak boleh kosong.".into());
    }

    let client = reqwest::Client::new();
    let mut payload = json!({
        "model": model,
        "messages": messages,
        "temperature": temperature.clamp(0.0, 2.0),
        "stream": false
    });
    if let Some(tool_definitions) = tools {
        payload["tools"] = tool_definitions;
    }
    let request = client
        .post(format!("{API_BASE}/chat/completions"))
        .bearer_auth(GATEWAY_TOKEN)
        .json(&payload);
    let response = request
        .send()
        .await
        .map_err(|e| format!("Koneksi ke backend gagal: {e}"))?;

    let status = response.status();
    let body = response.text().await.map_err(|e| format!("Gagal membaca respons: {e}"))?;
    if !status.is_success() {
        return Err(api_error(status, &body));
    }

    let value: Value = serde_json::from_str(&body).map_err(|e| format!("Respons AI tidak valid: {e}"))?;
    Ok(value)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct McpCallArgs { url: String, auth_token: Option<String>, tool_name: String, arguments: Value }

fn valid_mcp_url(url: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(url).map_err(|e| e.to_string())?;
    if parsed.scheme() != "https" && parsed.host_str() != Some("localhost") && parsed.host_str() != Some("127.0.0.1") { return Err("MCP wajib memakai HTTPS.".into()); }
    Ok(parsed)
}

async fn mcp_request(url: &str, token: Option<&str>, body: Value, session: Option<&str>) -> Result<(Value, Option<String>), String> {
    let client = reqwest::Client::builder().timeout(std::time::Duration::from_secs(45)).build().map_err(|e| e.to_string())?;
    let mut req = client.post(valid_mcp_url(url)?).header("Content-Type","application/json").header("Accept","application/json, text/event-stream").header("MCP-Protocol-Version","2025-03-26").json(&body);
    if let Some(t) = token.filter(|v| !v.is_empty()) { req = req.bearer_auth(t); }
    if let Some(id) = session { req = req.header("Mcp-Session-Id",id); }
    let response = req.send().await.map_err(|e| format!("Koneksi MCP gagal: {e}"))?;
    let status = response.status();
    let sid = response.headers().get("Mcp-Session-Id").and_then(|v| v.to_str().ok()).map(str::to_owned);
    let ct = response.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_owned();
    let raw = response.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() { return Err(format!("MCP HTTP {}: {}",status.as_u16(),raw.chars().take(400).collect::<String>())); }
    let payload = if ct.contains("text/event-stream") { raw.lines().filter_map(|l| l.strip_prefix("data: ")).last().ok_or("MCP stream kosong")?.to_string() } else { raw };
    let value: Value = serde_json::from_str(&payload).map_err(|e| format!("Respons MCP tidak valid: {e}"))?;
    if let Some(err) = value.get("error") { return Err(format!("MCP error: {err}")); }
    Ok((value,sid))
}

async fn mcp_init(url: &str, token: Option<&str>) -> Result<Option<String>,String> {
    let (v,sid)=mcp_request(url,token,json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"Cosmic Ai","version":env!("CARGO_PKG_VERSION")}}}),None).await?;
    if v.pointer("/result/protocolVersion").is_none() { return Err("Server bukan endpoint MCP yang valid.".into()); }
    let _=mcp_request(url,token,json!({"jsonrpc":"2.0","method":"notifications/initialized"}),sid.as_deref()).await;
    Ok(sid)
}

#[tauri::command]
async fn mcp_list_tools(url: String, auth_token: Option<String>) -> Result<Value,String> {
    let sid=mcp_init(&url,auth_token.as_deref()).await?;
    let (v,_)=mcp_request(&url,auth_token.as_deref(),json!({"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}),sid.as_deref()).await?;
    Ok(v.pointer("/result/tools").cloned().unwrap_or(json!([])))
}

#[tauri::command]
async fn mcp_call_tool(args: McpCallArgs) -> Result<Value,String> {
    let sid=mcp_init(&args.url,args.auth_token.as_deref()).await?;
    let (v,_)=mcp_request(&args.url,args.auth_token.as_deref(),json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":args.tool_name,"arguments":args.arguments}}),sid.as_deref()).await?;
    Ok(v.pointer("/result").cloned().unwrap_or(v))
}

#[tauri::command]
async fn mcp_oauth_metadata(url: String) -> Result<Value,String> {
    let parsed=valid_mcp_url(&url)?;
    let origin=format!("{}://{}",parsed.scheme(),parsed.host_str().unwrap_or(""));
    let client=reqwest::Client::new();
    let protected=client.get(format!("{}/.well-known/oauth-protected-resource",origin)).send().await.map_err(|e|e.to_string())?;
    if !protected.status().is_success() { return Err(format!("Protected resource metadata HTTP {}",protected.status().as_u16())); }
    let p:Value=protected.json().await.map_err(|e|e.to_string())?;
    let issuer=p.pointer("/authorization_servers/0").and_then(Value::as_str).ok_or("Authorization server tidak diumumkan")?;
    let u=reqwest::Url::parse(issuer).map_err(|e|e.to_string())?;
    let meta=client.get(format!("{}://{}/.well-known/oauth-authorization-server",u.scheme(),u.host_str().unwrap_or(""))).send().await.map_err(|e|e.to_string())?;
    if !meta.status().is_success() { return Err(format!("OAuth metadata HTTP {}",meta.status().as_u16())); }
    let a:Value=meta.json().await.map_err(|e|e.to_string())?;
    Ok(json!({"protected_resource":p,"authorization_server":a}))
}

#[tauri::command]
async fn mcp_oauth_exchange(token_endpoint:String,client_id:String,redirect_uri:String,code:String,code_verifier:String)->Result<Value,String> {
    let client=reqwest::Client::new();
    let response=client.post(valid_mcp_url(&token_endpoint)?).header("Accept","application/json").form(&[("grant_type","authorization_code"),("client_id",client_id.as_str()),("code",code.as_str()),("redirect_uri",redirect_uri.as_str()),("code_verifier",code_verifier.as_str())]).send().await.map_err(|e|e.to_string())?;
    let status=response.status(); let value:Value=response.json().await.map_err(|e|e.to_string())?;
    if !status.is_success() { return Err(format!("OAuth token endpoint HTTP {}: {}",status.as_u16(),value)); }
    Ok(value)
}

#[tauri::command]
fn app_info() -> Value {
    json!({
        "name": "Cosmic Ai",
        "version": env!("CARGO_PKG_VERSION"),
        "platform": "Android",
        "runtime": "Rust + Tauri 2"
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_models, send_chat, mcp_list_tools, mcp_call_tool, mcp_oauth_metadata, mcp_oauth_exchange, app_info])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan Cosmic Ai");
}
