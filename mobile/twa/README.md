# SanayiPro Android APK (PWA + Trusted Web Activity / Bubblewrap)

## Mimari Seçim
SanayiPro; Next.js 16 App Router, Server Actions, HTTP-only oturum çerezleri (`sanayipro-session`, `sanayipro-tenant`) ve sunucu tarafı PostgreSQL RLS altyapısına sahip dinamik bir web uygulamasıdır.  
Bu nedenle mevcut backend ve güvenlik akışını bozmamak için **PWA + Trusted Web Activity (TWA / Bubblewrap)** mimarisi kullanılmıştır.

## Gereken Araçlar
1. **JDK 17+** (`java`, `javac`, `keytool`)
2. **Android SDK** (`ANDROID_HOME`, `sdkmanager`, `build-tools`, `platform-tools`)
3. **Bubblewrap CLI** (`npm i -g @bubblewrap/cli`)

## Kurulum & APK Üretimi
1. `<YAYIN_DOMAINI>` alanını gerçek HTTPS alan adınızla değiştirerek `twa-manifest.json` oluşturun (ör. `bubblewrap init --manifest=https://<YAYIN_DOMAINI>/sanayipro/manifest.webmanifest`).
2. `bubblewrap build` komutuyla imzalı `app-release-signed.apk` çıktısını üretin.
3. Üretilen APK'nın SHA-256 parmak izini (`keytool -list -v -keystore android.keystore`) alıp alan adınızın **kök dizinine** yerleştirin:
   `https://<YAYIN_DOMAINI>/.well-known/assetlinks.json`
   *(Chrome'un adres çubuğunu gizlemesi için `assetlinks.json` dosyasının alt klasörde değil, doğrudan alan adı kökünde sunulması gerekir.)*
