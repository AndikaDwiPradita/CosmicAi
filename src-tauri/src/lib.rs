use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const API_BASE: &str = "https://9router-production-8dbef2bd.up.railway.app";

#[derive(Debug, Deserialize, Serialize)]
struct ChatMessage {
    role: String,
    content: String,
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
async fn get_models(api_key: String) -> Result<Vec<ModelItem>, String> {
    let client = reqwest::Client::new();
    let mut request = client.get(format!("{API_BASE}/v1/models"));
    if !api_key.trim().is_empty() {
        request = request.bearer_auth(api_key.trim());
    }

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

    let models = rows.iter().filter_map(|item| {
        let id = item.get("id")?.as_str()?.to_string();
        let name = item.get("name").and_then(Value::as_str).unwrap_or(&id).to_string();
        Some(ModelItem { id, name })
    }).collect();

    Ok(models)
}

#[tauri::command]
async fn send_chat(api_key: String, model: String, messages: Vec<ChatMessage>, temperature: f32) -> Result<String, String> {
    if api_key.trim().is_empty() {
        return Err("Masukkan API key 9Router terlebih dahulu melalui Pengaturan.".into());
    }
    if model.trim().is_empty() {
        return Err("Pilih model AI terlebih dahulu.".into());
    }
    if messages.is_empty() {
        return Err("Pesan tidak boleh kosong.".into());
    }

    let client = reqwest::Client::new();
    let response = client
        .post(format!("{API_BASE}/v1/chat/completions"))
        .bearer_auth(api_key.trim())
        .json(&json!({
            "model": model,
            "messages": messages,
            "temperature": temperature.clamp(0.0, 2.0),
            "stream": false
        }))
        .send()
        .await
        .map_err(|e| format!("Koneksi ke AI gagal: {e}"))?;

    let status = response.status();
    let body = response.text().await.map_err(|e| format!("Gagal membaca respons: {e}"))?;
    if !status.is_success() {
        return Err(api_error(status, &body));
    }

    let value: Value = serde_json::from_str(&body).map_err(|e| format!("Respons AI tidak valid: {e}"))?;
    value.pointer("/choices/0/message/content")
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| "Respons AI tidak memiliki teks jawaban.".into())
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
        .invoke_handler(tauri::generate_handler![get_models, send_chat, app_info])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan Cosmic Ai");
}
