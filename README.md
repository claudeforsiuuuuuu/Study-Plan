# 자기주도 학습 플래너

학원 시간표 캘린더, 수업 기록(출결·수업 주제·숙제·영상 링크·파일·메모), 자동 공부 계획, 개인 공부, 남은 숙제 리스트, 메모장을 관리하는 앱입니다.
휴대폰 홈 화면에 추가하면 앱처럼 바로 열리고, 인터넷이 없어도 열립니다.

**앱 주소:** https://claudeforsiuuuuuu.github.io/Study-Plan/

## 휴대폰에 설치하기

- **아이폰:** Safari로 앱 주소를 열고 → 아래쪽 공유 버튼 → ‘홈 화면에 추가’ → ‘추가’
- **안드로이드:** Chrome으로 앱 주소를 열고 → 오른쪽 위 ⋮ 메뉴 → ‘앱 설치’ 또는 ‘홈 화면에 추가’

## 알아 둘 점

- 학원 시간표는 코드에 들어 있지 않습니다. 각자 기기(로그인하면 계정)에 저장되고, 설정 → 시간표에서 복사하거나 바꿀 수 있습니다.
- 로그인하지 않으면 기록은 그 기기 안에만 저장됩니다. 휴대폰을 바꾸기 전에는 앱의 설정 → 데이터 백업을 해 두세요.
- 수업 기록에 넣은 파일(PDF·한글 파일·사진 등, 하나에 25MB까지)은 기기 안에 저장되고, 로그인하면 계정에도 올라가 다른 기기에서 열 수 있습니다. PDF는 앱 안에서 보고, 한글 파일은 ‘다른 앱에서 열기’로 한컴오피스 뷰어 같은 앱에서 엽니다. 파일은 백업 글에는 들어가지 않습니다.
- 설정 → 기기 연동에서 같은 이메일로 로그인한 기기(예: 휴대폰과 아이패드)끼리 기록이 자동으로 맞춰집니다. 인터넷이 없을 때 적은 기록도 연결되면 합쳐집니다.
- 앱을 고치면 다음에 인터넷이 될 때 열 때 자동으로 새 버전이 됩니다. 기록은 그대로 남습니다.

## 기기 연동 (Firebase)

연동은 Firebase의 이메일 로그인과 Firestore를 씁니다. `main.js`의 `FB` 값(apiKey, projectId)에 Firebase 웹 앱 설정값이 들어 있습니다.
Firestore 보안 규칙은 각자 자기 기록(과 자기 파일)만 읽고 쓸 수 있게 둡니다. 파일은 `planners/{uid}/files/` 아래에 700KB씩 나눠 저장합니다.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /planners/{uid} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
      match /files/{file} {
        allow read, write: if request.auth != null && request.auth.uid == uid;
      }
    }
  }
}
```

## 파일

| 파일 | 내용 |
| --- | --- |
| `index.html` | 화면 구조 |
| `style.css` | 디자인 (세로·가로 모드) |
| `main.js` | 캘린더, 기록, 자동 공부 계획, 기기 연동 |
| `manifest.webmanifest`, `icons/` | 홈 화면 앱 설정과 아이콘 |
| `sw.js` | 오프라인에서도 열리게 하는 파일 |
| `vendor/pdfjs/` | PDF 보기 ([PDF.js](https://github.com/mozilla/pdf.js), Apache-2.0) |
