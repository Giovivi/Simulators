use base64::Engine;
use tauri_plugin_dialog::DialogExt;

/// Salva um arquivo exportado por um simulador (imagem, CSV, cena em JSON).
/// Recebe o nome sugerido e o conteúdo em base64, abre a janela "Salvar como"
/// do sistema e devolve `true` se o arquivo foi gravado ou `false` se a pessoa
/// cancelou. O base64 vai como argumento JSON comum porque, no Linux, a ponte
/// entre a página e o Rust não entrega corpos binários de forma uniforme.
#[tauri::command]
async fn salvar_arquivo(app: tauri::AppHandle, nome: String, base64: String) -> Result<bool, String> {
    let dados = base64::engine::general_purpose::STANDARD
        .decode(base64.as_bytes())
        .map_err(|e| format!("conteúdo inválido: {e}"))?;
    let escolhido = app.dialog().file().set_file_name(&nome).blocking_save_file();
    let Some(caminho) = escolhido else {
        return Ok(false);
    };
    let caminho = caminho.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&caminho, dados).map_err(|e| e.to_string())?;
    Ok(true)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![salvar_arquivo])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o aplicativo");
}
