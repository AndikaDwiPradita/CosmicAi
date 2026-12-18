use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

const API_BASE: &str = "https://cosmic-ai-backend-api-production.up.railway.app/v1";
const GATEWAY_TOKEN: &str = "cosmic-app-2026";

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

    // Cosmic Ai hanya menampilkan model yang sudah dikurasi dan kompatibel.
    // Daftar ini mengikuti model gratis yang tersedia pada konfigurasi backend saat ini.
    const ALLOWED_MODELS: &[&str] = &[
        "orcarouter/free",
        "deepseek/deepseek-v4-flash-free",
        "deepseek/deepseek-v4.1-flash-free",
        "z-ai/glm-5.3-flash-free",
    ];

    let mut models: Vec<ModelItem> = rows.iter().filter_map(|item| {
        let id = item.get("id")?.as_str()?.to_string();
        if !ALLOWED_MODELS.contains(&id.as_str()) {
            return None;
        }
        let name = item.get("name").and_then(Value::as_str).unwrap_or(&id).to_string();
        Some(ModelItem { id, name })
    }).collect();
    models.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));

    Ok(models)
}

#[tauri::command]
async fn send_chat(model: String, messages: Vec<ChatMessage>, temperature: f32) -> Result<String, String> {
    if model.trim().is_empty() {
        return Err("Pilih model AI terlebih dahulu.".into());
    }
    if messages.is_empty() {
        return Err("Pesan tidak boleh kosong.".into());
    }

    let client = reqwest::Client::new();
    let request = client
        .post(format!("{API_BASE}/chat/completions"))
        .bearer_auth(GATEWAY_TOKEN)
        .json(&json!({
            "model": model,
            "messages": messages,
            "temperature": temperature.clamp(0.0, 2.0),
            "stream": false
        }));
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
