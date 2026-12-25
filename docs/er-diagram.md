# Veri modeli (ER diyagramı)

Bu belge veritabanının bütün tablolarını modül modül gösterir: önce çekirdek (kimlik, etkinlik, ayarlar), sonra başvuru, eğitim, hakediş, takım ve jam, oyun, jüri, bildirim, galeri ve bütçe. Şemanın kendisi `prisma/schema.prisma`, değiştirilemezlik tetikleyicileri `prisma/sql/` altındadır.

## Çekirdek: kimlik, etkinlik, ayarlar

```mermaid
erDiagram
    User ||--o{ Session : "oturum açar"
    User ||--o{ AuthToken : "tek kullanımlık token"
    User |o--o{ LoginAttempt : "giriş denemeleri"
    User ||--o{ EventRoleAssignment : "rol alır"
    Event ||--o{ EventRoleAssignment : "rolleri tanımlar"
    User ||--o{ RoleRequest : "rol ister"
    Event ||--o{ RoleRequest : "rol istekleri"
    Event ||--|| EventSettings : "ayarlarını tutar"
    Event ||--o{ EventPhase : "aşamalara ayrılır"
    Event ||--o{ EventTheme : "tema sürümleri"
    Event |o--o| EventTheme : "aktif tema"
    Event |o--o{ Event : "kopyalandığı etkinlik"
    User ||--o{ FileObject : "yükler"
    Event |o--o{ FileObject : "dosyaları"
    User |o--o{ AuditLog : "işlem yapar"
    Event |o--o{ AuditLog : "işlem kaydı"
    Faculty ||--o{ Department : "bölümleri"
    Event ||--o{ EventSponsor : "sponsorları"
    Event ||--o{ EventFaq : "SSS"

    User {
        string id PK
        string email UK "küçük harfe çevrilmiş"
        string name
        string passwordHash "argon2id"
        string studentNumber UK "öğrenciler için"
        string schoolEmail UK "kişisel e-postaya geçince beyan; doğrulanmadı"
        string claimedStudentNumber UK "kişisel e-postaya geçince beyan"
        string phone
        datetime emailVerifiedAt
        boolean isActive
        boolean isSystemAdmin
        boolean mustChangePassword
    }
    Session {
        string id PK "token'ın SHA-256 özeti"
        string userId FK
        datetime expiresAt
        string ipAddress
        string userAgent
        boolean viaRegistration "kayıtta açılan oturum"
    }
    LoginAttempt {
        string id PK
        string email "kayıtsız adresler de tutulur"
        string ipAddress
        boolean success
        string userId FK
        datetime createdAt
    }
    EventSponsor {
        string id PK
        string eventId FK
        string name
        string url
        string tier
        int order
        enum contribution "CASH, IN_KIND (7-C)"
        decimal amount "nakdi tutar ya da ayni tahmini değer"
        string inKindNote
        string logoFileId FK
    }
    EventFaq {
        string id PK
        string eventId FK
        string question
        string answer
        int order
    }
    AuthToken {
        string id PK
        string userId FK
        enum type "EMAIL_VERIFY, PASSWORD_RESET, ACTIVATION"
        string tokenHash UK
        datetime expiresAt
        datetime usedAt "tek kullanım"
    }
    Event {
        string id PK
        string slug UK
        string name
        int year
        enum status "DRAFT, PUBLISHED, ARCHIVED"
        string copiedFromId FK
        string activeThemeId FK
    }
    EventRoleAssignment {
        string id PK
        string eventId FK
        string userId FK
        enum role "ORGANIZER, INSTRUCTOR, ASSISTANT_INSTRUCTOR, JURY, PARTICIPANT, APPLICANT"
    }
    RoleRequest {
        string id PK
        string userId FK
        string eventId FK
        enum role "ORGANIZER, INSTRUCTOR, ASSISTANT_INSTRUCTOR, JURY"
        enum status "PENDING, APPROVED, REJECTED"
        string decidedById FK
    }
    EventSettings {
        string eventId PK
        string allowedEmailDomain
        int programmerQuota
        int designerQuota
        int reserveCount
        int[] priorityGrades
        int gradeBonus
        decimal attendanceThreshold
        int lateAfterMinutes
        int checkInBeforeMinutes
        int checkInAfterMinutes
        int teamCount
        int programmersPerTeam
        int designersPerTeam
        json scoringWeights
    }
    EventPhase {
        string id PK
        string eventId FK
        enum type "APPLICATION, TRAINING, COMPETITION, RESULTS"
        datetime startsAt
        datetime endsAt
    }
    EventTheme {
        string id PK
        string eventId FK
        int version
        string primaryColor
        string fontFamily
        json homeLayout
        datetime publishedAt
    }
    FileObject {
        string id PK
        enum bucket "PUBLIC, PRIVATE"
        string storageKey UK "rastgele UUID"
        string originalName
        string mimeType
        int sizeBytes
        string sha256
    }
    AuditLog {
        string id PK
        string actorId FK
        string eventId FK
        string action
        string entityType
        string entityId
        json before
        json after
        datetime createdAt
    }
    Faculty {
        string id PK
        string name UK
    }
    Department {
        string id PK
        string facultyId FK
        string name
    }
```

## Tasarım kararları

| Karar | Neden |
| --- | --- |
| Kayıtta istenen rol `RoleRequest` içinde, onaylanınca `EventRoleAssignment` olur | Formdan gelen rol isteği yetki vermez; yetki yalnızca atamalardan hesaplanır. |
| Roller `User` tablosunda değil, `EventRoleAssignment` içinde | Aynı kişi bir etkinlikte katılımcı, sonraki yıl eğitmen olabilir (madde 01). Yetki her zaman "bu kullanıcının bu etkinlikteki rolü" sorusuyla kontrol edilir. |
| Yalnızca sistem yöneticiliği `User` üzerinde | Etkinlikten bağımsız tek rol bu. |
| Oturum ve token'ların kendisi değil özeti saklanır | Veritabanı sızsa bile oturumlar ve sıfırlama bağlantıları kullanılamaz. |
| `AuthToken.usedAt` | Geçici şifre / aktivasyon bağlantısı ikinci kez kullanılamaz (kabul testi 05). |
| `EventSettings` ayrı tablo, 1–1 | Madde 20: kontenjan, öncelik, eşik, takım kuralları koddan değil buradan okunur. "Önceki etkinlikten kopyala" tek satır kopyalamaktır. |
| `EventTheme` sürümlü, etkinlik aktif sürümü gösterir | Yeni tema eskisini silmez; arşivlenen etkinlik kendi temasıyla kalır (kabul testi 20). |
| `FileObject.storageKey` rastgele, orijinal ad ayrı | Kullanıcının verdiği dosya adı depolamada yol olarak kullanılmaz (dosya güvenliği). |
| `AuditLog` genel tablo, eski ve yeni değer JSON | Kabul, ödeme onayı, puan ve yoklama değişikliği gibi tüm kritik işlemler tek yerde izlenir. |
| Silme yerine durum alanları (`status`, `isActive`, `usedAt`) | Geçmiş etkinliklerin verisi bozulmaz. |

## Veri saklama alanları

Saklama süresi dolan kişisel veri silinirken kayıtlar silinmez, işaretlenir ([data-retention.md](data-retention.md)):

| Tablo | Alan | Anlamı |
| --- | --- | --- |
| `FileObject` | `purgedAt` | Dosyanın kendisi depodan silindi; ad, boyut ve özet denetim için kaldı. `(deletedAt, purgedAt)` indeksli. |
| `Application` | `personalDataPurgedAt` | Transkript ve telefon silindi; ad, öğrenci numarası ve karar kaldı (önceki ret kuralı, KT-03). |

## Başvurular ve e-posta kuyruğu (Faz 4)

```mermaid
erDiagram
    Event ||--o{ Application : "başvurular"
    User ||--o{ Application : "başvurur"
    Application }o--|| Faculty : "fakülte"
    Application }o--|| Department : "bölüm"
    Application }o--|| FileObject : "transkript (özel kova)"
    Event ||--o{ ApplicationFormField : "ek sorular"
    Application ||--o{ ApplicationAnswer : "cevaplar"
    ApplicationFormField ||--o{ ApplicationAnswer : "cevaplar"
    Event |o--o{ EmailMessage : "e-postalar"
    Application ||--o{ ApplicationReview : "organizatör puanları"
    User ||--o{ ApplicationReview : "puan verir"

    Application {
        string id PK
        string eventId FK "eventId + userId benzersiz"
        string userId FK
        enum category "PROGRAMMER, DESIGNER"
        enum status "SUBMITTED, ACCEPTED, RESERVE, REJECTED, CONFIRMED, DECLINED, EXPIRED, WITHDRAWN"
        string studentNumber
        int grade
        decimal gpa
        string githubUrl
        string transcriptFileId FK
        datetime studentVerifiedAt
    }
    ApplicationFormField {
        string id PK
        string eventId FK
        string label
        enum type "TEXT, TEXTAREA, NUMBER, URL, SELECT, CHECKBOX"
        boolean required
        string[] options
        boolean isActive
    }
    ApplicationAnswer {
        string id PK
        string applicationId FK "applicationId + fieldId benzersiz"
        string fieldId FK
        string value
    }
    ApplicationReview {
        string id PK
        string applicationId FK "applicationId + reviewerId benzersiz"
        string reviewerId FK
        int portfolio "1-5"
        int experience "1-5"
        int tech "1-5"
        int motivation "1-5"
        int githubOverride "0-100, gerekçeli"
        string privateNote
    }
    GithubProfile {
        string username PK
        string status "ok, not_found, unavailable"
        int score
        json breakdown
        datetime fetchedAt
    }
    EmailMessage {
        string id PK
        string kind
        string to
        enum status "PENDING, SENDING, SENT, FAILED"
        int attempts
        string lastError
        datetime sendAfter
    }
```

## Eğitim kampı ve yoklama (Faz 5)

```mermaid
erDiagram
    Event ||--o{ TrainingSession : "eğitim oturumları"
    TrainingSession ||--o{ TrainingStaff : "eğitmenler"
    User ||--o{ TrainingStaff : "eğitim verir"
    TrainingSession ||--o{ TrainingMaterial : "materyaller"
    TrainingMaterial }o--o| FileObject : "dosya"
    TrainingSession ||--o{ TrainingQuestion : "sorular"
    TrainingSession ||--o{ TrainingRating : "değerlendirmeler"
    TrainingSession ||--o{ AttendanceRecord : "yoklama"
    User ||--o{ AttendanceRecord : "katılım"
    AttendanceRecord ||--o{ AttendanceChangeLog : "değişiklik kaydı"

    TrainingSession {
        string id PK
        string eventId FK
        string title
        datetime startsAt
        datetime endsAt
        int plannedMinutes
    }
    TrainingStaff {
        string sessionId FK "sessionId + userId benzersiz"
        string userId FK
        enum role "INSTRUCTOR, ASSISTANT"
    }
    TrainingRating {
        string sessionId FK "sessionId + userId benzersiz"
        string userId FK
        int score "1-5"
    }
    AttendanceRecord {
        string sessionId FK "sessionId + userId benzersiz"
        string userId FK
        enum status "PRESENT, LATE, EXCUSED, ABSENT"
        string method "MANUAL, QR"
    }
    AttendanceChangeLog {
        string recordId FK
        enum oldStatus
        enum newStatus
        string changedById FK
        datetime createdAt
    }
```

## Hakediş ve yaratıcı girdiler

```mermaid
erDiagram
    Event ||--o{ RateCard : "tarifeler"
    RateCard }o--o| User : "kişiye özel"
    RateCard }o--o| TrainingSession : "oturuma özel"
    TrainingSession ||--o{ Payout : "hakedişler"
    User ||--o{ Payout : "eğitmen"
    Payout ||--o{ PayoutAdjustment : "düzeltmeler"
    Event ||--o{ CreativeInputType : "girdi türleri"
    CreativeInputType ||--o{ CreativeInput : "girdiler"
    User ||--o{ CreativeInput : "sahibi"

    RateCard {
        string eventId FK
        enum role "INSTRUCTOR, ASSISTANT"
        string userId FK "boşsa roldeki herkes"
        string sessionId FK "boşsa tüm oturumlar"
        decimal hourlyRate
        datetime createdAt "en yenisi geçerli"
    }
    Payout {
        string sessionId FK "sessionId + userId benzersiz"
        string userId FK
        int minutes "gerçekleşen süre"
        decimal hourlyRate "onay anındaki kopya"
        decimal amount
        enum status "PENDING, APPROVED, PAID"
        string approvedById FK
    }
    PayoutAdjustment {
        string payoutId FK
        decimal amountDelta "eksi olabilir"
        string reason
        string createdById FK
    }
    CreativeInputType {
        string eventId FK
        enum kind "CONCEPT, COLOR, SENTENCE"
        int count
    }
    CreativeInput {
        string userId FK "userId + typeId + position benzersiz"
        string typeId FK
        int position
        string value
    }
```

## Takımlar ve Game Jam

```mermaid
erDiagram
    Event ||--o{ TeamGenerationRun : "oluşturma denemeleri"
    TeamGenerationRun ||--o{ Team : "kurulan takımlar"
    Event ||--o{ Team : "takımlar"
    Team ||--o{ TeamMember : "üyeler"
    Event ||--o{ Workspace : "çalışma alanları"
    Workspace |o--o{ Team : "çalıştığı salon"
    User ||--o{ TeamMember : "üyelik"
    Event ||--o{ TeamChangeLog : "elle değişiklikler"
    Event ||--o| JamTheme : "tema"
    Team ||--o{ TeamTask : "görevler"
    Team ||--o{ Devlog : "devlog"
    Team ||--o{ SupportTicket : "destek talepleri"

    TeamGenerationRun {
        enum status "PREVIEW, APPLIED, DISCARDED"
        json settings
        json result "önizlenen takımlar"
    }
    TeamMember {
        string eventId FK "eventId + userId benzersiz"
        string teamId FK
        enum category "PROGRAMMER, DESIGNER"
    }
    TeamChangeLog {
        enum action "ADDED, MOVED, REMOVED"
        string reason "zorunlu"
        string changedById FK
    }
    JamTheme {
        string eventId PK
        string title
        datetime revealAt "önce kimse göremez"
        datetime notifiedAt
    }
    TeamTask {
        enum status "TODO, DOING, DONE"
        string assigneeId FK
    }
    SupportTicket {
        enum status "OPEN, CLAIMED, RESOLVED"
        string claimedById FK
    }
```

## Oyun teslimi

```mermaid
erDiagram
    Team ||--o| Game : "oyun"
    Game ||--o{ GameVersion : "sürümler"
    Game |o--o| GameVersion : "jüriye giden sürüm"
    GameVersion }o--o| FileObject : "yüklenen zip"
    Game ||--o{ GameScreenshot : "ekran görüntüleri"
    Game ||--o{ GameCredit : "üyeler ve görevleri"

    Game {
        string teamId FK "takım başına bir oyun"
        string slug "kalıcı adres /oyunlar/slug"
        enum status "DRAFT, FINALIZED, PUBLISHED"
        string finalVersionId FK
    }
    GameVersion {
        int number "gameId + number benzersiz"
        enum kind "HTML5, LINK"
        string storagePrefix "oyun kovasında games/uuid"
        datetime createdAt "teslim zamanı"
    }
```

## Jüri, ödüller ve halk oyları

```mermaid
erDiagram
    Event ||--o{ JuryCriterion : "kriterler"
    Game ||--o{ JuryAssignment : "atanan jüriler"
    User ||--o{ JuryAssignment : "jüri"
    Game ||--o{ JuryEvaluation : "değerlendirmeler"
    JuryEvaluation ||--o{ JuryScore : "kriter puanları"
    JuryCriterion ||--o{ JuryScore : "puanlar"
    Event ||--o{ AwardCategory : "ödüller"
    Game ||--o{ PublicVote : "halk oyları"

    JuryCriterion {
        int minScore
        int maxScore
        int weight "toplam 100"
    }
    JuryEvaluation {
        string gameId FK "gameId + juryUserId benzersiz"
        string juryUserId FK
        enum status "DRAFT, SUBMITTED (değişmez)"
        string comment
    }
    AwardCategory {
        enum kind "JURY_RANK, PUBLIC_VOTE, MANUAL"
        int rank
        string gameId FK "elle seçilen kazanan"
    }
    PublicVote {
        string eventId FK "eventId + userId benzersiz"
        string gameId FK
    }
```

`RateLimitHit` ilişkisiz bir sayaç tablosudur: `key` (ör. `vote:user:…`, `gallery:comment:…`, `register:ip:…`)
ve `createdAt`; `(key, createdAt)` indeksli. Veritabanında tutulan hız sınırları (halk oyu, galeri yükleme, yorum
ve şikâyet, kayıt) birden çok sunucuda da ortak çalışır (`src/lib/rate-limit.ts`); iki günden eski kayıtları
zamanlanmış iş siler.

## Duyuru, bildirim ve belgeler

```mermaid
erDiagram
    Event ||--o{ Announcement : "duyurular"
    User ||--o{ Notification : "bildirimler"
    Event ||--o{ EmailTemplate : "e-posta şablonları"
    Event ||--o{ CertificateTemplate : "belge şablonları"
    Event ||--o{ Certificate : "belgeler"
    User ||--o{ Certificate : "sahibi"
    Certificate }o--o| FileObject : "PDF"

    Announcement {
        enum[] audience "boşsa herkes"
        datetime publishAt
        datetime publishedAt
        bool sendEmail
    }
    Notification {
        string userId FK
        datetime readAt "boşsa okunmamış"
    }
    Certificate {
        string number "herkese açık, benzersiz"
        string key "etkinlik:kişi:tür:ödül benzersiz"
        enum type "PARTICIPANT, INSTRUCTOR, ASSISTANT, JURY, AWARD"
        enum status "PENDING, ISSUED, FAILED, REVOKED"
    }
    ReminderLog {
        string key "aynı hatırlatma iki kez gitmez"
    }
```

## Galeri

```mermaid
erDiagram
    Event ||--o{ MediaAlbum : "albümler"
    Event ||--o{ MediaPost : "paylaşımlar"
    MediaAlbum ||--o{ MediaPost : "içerik"
    MediaPost ||--o{ MediaLike : "beğeniler"
    MediaPost ||--o{ MediaComment : "yorumlar"
    MediaPost ||--o{ MediaTag : "kişi/takım etiketleri"
    MediaPost ||--o{ MediaReport : "bildirimler"

    MediaPost {
        enum kind "IMAGE, VIDEO"
        enum visibility "PUBLIC, EVENT"
        enum status "VISIBLE, HIDDEN"
        string fileId FK "özel kova"
        string thumbFileId FK "WebP küçük kopya"
    }
    MediaLike {
        string postId FK "postId + userId benzersiz"
    }
    MediaReport {
        string reporterId FK "postId + reporterId benzersiz"
        enum status "OPEN, RESOLVED"
    }
```

## Faz 7-C: bütçe, envanter, ikram ve organizatör görevleri

Onaylı hakedişler, ikram planı, etkinlik için satın alınan ekipman ve nakdi sponsorluklar `BudgetItem` tablosuna kopyalanmaz. Maliyet raporu bunları rapor anında hesaplar; böylece çift sayım olmaz ve hakediş düzeltmeleri rapora kendiliğinden yansır.

```mermaid
erDiagram
    Event ||--o{ BudgetItem : "elle girilen gelir/gider"
    Event ||--o{ EquipmentItem : "envanter"
    EquipmentItem ||--o{ EquipmentAssignment : "tahsisler"
    Team ||--o{ EquipmentAssignment : "aldığı ekipman"
    Event ||--o{ CateringMeal : "ikram planı"
    Event ||--o{ OrganizerTask : "görevler"
    User |o--o{ OrganizerTask : "sorumlu"
    FileObject |o--o{ EventSponsor : "logo"

    BudgetItem {
        enum kind "INCOME, EXPENSE"
        string category
        decimal amount "12,2"
        date occurredOn
        string createdById FK
    }
    EquipmentItem {
        string name
        int quantity
        decimal unitCost "doluysa satın alındı, bütçeye gider"
    }
    EquipmentAssignment {
        int quantity "açık tahsislerin toplamı adedi geçemez"
        datetime returnedAt "boşsa takımda"
    }
    CateringMeal {
        date day "eventId + day + meal benzersiz"
        enum meal "BREAKFAST, LUNCH, DINNER, SNACK"
        int headcount
        decimal unitCost
    }
    OrganizerTask {
        enum status "TODO, IN_PROGRESS, DONE"
        datetime dueAt
        datetime completedAt "DONE olunca yazılır"
    }
```
