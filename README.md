# Cosmic Ai — Android

Aplikasi AI Android berbasis **Rust + Tauri 2** dengan antarmuka **Monochrome Glass**.

## Teknologi
- Rust untuk native app dan komunikasi API.
- Tauri 2 untuk runtime Android.
- HTML, CSS, JavaScript untuk UI WebView.
- GitHub Actions untuk build APK otomatis.

## Build APK di GitHub Actions
Workflow berjalan saat push ke `main` atau melalui tab **Actions → Build Android APK → Run workflow**. APK diunggah sebagai artifact.

## Build lokal
Prasyarat: Rust, Android SDK/NDK, JDK 17, Node.js, dan Tauri CLI 2.

```bash
cargo install tauri-cli --version "^2"
rustup target add aarch64-linux-android
cargo tauri android init --ci --skip-targets-install
cargo tauri android build --apk --target aarch64
```

## Koneksi AI
Aplikasi memakai endpoint 9Router yang telah ditentukan di `src-tauri/src/lib.rs`. Masukkan API key milikmu melalui menu Pengaturan. API key tidak disimpan di repository.

## Catatan
Build pertama menyiapkan proyek Android Tauri di runner GitHub Actions. Pastikan workflow selesai sukses sebelum menganggap APK siap digunakan.
