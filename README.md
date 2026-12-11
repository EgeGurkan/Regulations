# Yangın Yönetmeliği Stüdyosu

**Binaların Yangından Korunması Hakkında Yönetmelik** (19.12.2007 ve 27.11.2026) hükümlerine göre büro ve hizmet binalarının teknik ön değerlendirmesini yapan, **3D etkileşimli bina modelleyicisi** ve **Excel (`.xlsx`) içe/dışa aktarım** desteği sunan modern, tamamen tarayıcı tabanlı (client-side) web uygulamasıdır.

- **Canlı Uygulama (GitHub Pages):** [https://egegurkan.github.io/Regulations/](https://egegurkan.github.io/Regulations/)

---

## Özellikler

- **İki Seçilebilir Değerlendirme Modu:**
  - **2026 Gap:** Tüm yapıları 27.11.2026 tarihli yeni yönetmeliğin eşiklerine göre denetler ve geçiş açığını raporlar.
  - **2026 Hukuki Muafiyet (Md. 141):** 2007 yönetmeliğine uygun mevcut yapılarda yalnızca hukuken zorunlu kılınan **EV Şarj (Md. 60)** ve **GES (Md. 141/5)** tedbirlerini denetler.
- **Çoklu Bina Fonksiyonu & v9 (83 Sütun) Uyumluluğu:**
  - `Tür` sütununa göre Büro/Şube (`10 m²/kişi`), Depo/Arşiv (`30 m²/kişi`), Müze (`5 m²/kişi`) ve Lokal/Sosyal Tesis (`1,5 m²/kişi`) katsayıları ve kaçış mesafeleri otomatik hesaplanır.
  - v9 (`A..CE`, 83 sütun), v8/v7 (`A..BY`, 77 sütun) ve v6 (`A..BW`, 75 sütun) Excel şablonlarını otomatik tanır.
- **Etkileşimli 3D Bina / Şube Modelleyici (Three.js):**
  - Bina/yapı yüksekliği, kat ve bodrum sayısı, alan, çıkış kapısı ölçüleri, açılma yönü yayı, koridor genişliği, çıkmaz koridor, kaçış mesafesi, 3D merdiven basamakları, rampa, yangın tüpleri, yangın dolabı, sprinkler, duman dedektörleri, çatı/cephe GES ve EV şarj ünitesi canlı olarak güncellenir.
  - 3D üzerindeki ölçü etiketlerine tıklayarak ilgili parametreye doğrudan odaklanılabilir.
  - Boşta kaldığında yumuşak geçişle **İzometrik** görünüme döner ve otomatik dönmeye başlar.
- **Excel İçe ve Dışa Aktarım (ExcelJS):**
  - Mevcut değerlendirme Excel tablolarını sürükle-bırak ile tarayıcıya yükler.
  - Yapılan düzenlemeleri orijinal şablon yapısını koruyarak ve formül hatalarını otomatik düzelterek tekrar `.xlsx` formatında dışa aktarır.
  - Tekrar içe aktarma yapıldığında mevcut verilerin silineceğine dair onay uyarısı verir ve belleği tamamen sıfırlar.
- **Düzenleme Modu & Gelişmiş Filtreleme:**
  - Yeni kayıt ekleme, kayıt silme ve kimlik/ekip bilgilerini düzenleme.
  - Bölge, durum, sorumlu kişi (yönetici, mimar, mühendis, tekniker) filtreleri ve aktif filtre uyarısı.
  - Mimari, Kaçış & Kapı, Sistemler ve Rapor sekmelerinde anlık alan/madde arama.
- **Modern Web & Minimal Tasarım:**
  - Derleme adımı gerektirmeyen saf ES Modules, CSS `@layer`, Container Queries, native `<dialog>` ve View Transitions API ile yüksek performanslı çalışır.

---

## KVKK, Gizlilik ve Sorumluluk Bildirimi

> **Önemli:** Bu uygulama yalnızca kuralları ve arayüzü içerir; depo ve kaynak kodlar içerisinde **hiçbir kişisel veri, kurum/şube bilgisi veya hassas kayıt bulunmaz.**

1. **%100 Tarayıcı İçi (Yerel / Client-Side) İşleme:**
   - Uygulama tamamen statik dosyalardan oluşur ve herhangi bir arka uç (backend) sunucusu, veritabanı veya bulut depolama servisi kullanmaz.
   - İçe aktardığınız Excel dosyaları, girdiğiniz ölçüler ve oluşturduğunuz raporlar **yalnızca kendi cihazınızın tarayıcı belleğinde (RAM)** işlenir; hiçbir veri dışarıya, geliştiriciye veya üçüncü taraflara gönderilmez.
2. **6698 Sayılı KVKK Kapsamında Aydınlatma:**
   - Uygulamanın geliştiricisi veya yayınlayıcısı tarafından 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında herhangi bir kişisel veri toplanmaz, kaydedilmez, işlenmez veya aktarılmaz.
   - Uygulama izleme çerezi (cookie), analitik aracı veya kalıcı tarayıcı depolaması (`localStorage`) kullanmaz; tarayıcı sekmesi kapatıldığında veya sayfa yenilendiğinde bellekteki tüm veriler kalıcı olarak silinir.
   - Kullanıcının kendi yerel bilgisayarından tarayıcıya yüklediği dosyalarda yer alabilecek kişisel veya kurumsal verilerin işlenmesine ve korunmasına ilişkin tüm yasal sorumluluk kullanıcıya aittir.
3. **Sorumluluk Reddi (Disclaimer):**
   - Bu yazılım, Binaların Yangından Korunması Hakkında Yönetmelik hükümlerine göre hızlı teknik ön değerlendirme ve görselleştirme amacıyla geliştirilmiş açık kaynaklı bir yardımcı araçtır.
   - Üretilen sonuçlar resmi proje onayı, itfaiye uygunluk raporu veya hukuki mütalaa yerine geçmez. Nihai tasarım, uygulama ve mevzuata uygunluk sorumluluğu ilgili proje müelliflerine, yapı sahiplerine ve yetkili idarelere aittir.

---

## Yerel Ortamda Çalıştırma

Herhangi bir paket kurulumu veya derleme adımı gerekmez. Depoyu indirdikten sonra yerel bir statik HTTP sunucusuyla çalıştırabilirsiniz:

```bash
python -m http.server 8765
```

Ardından tarayıcınızda `http://localhost:8765` adresini açmanız yeterlidir.

---

## Lisans

Bu proje [MIT Lisansı](./LICENSE) altında lisanslanmıştır.
