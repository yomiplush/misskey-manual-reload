# Privacy Policy / プライバシーポリシー

**Last updated / 最終更新日:** 2026-12-14  
**Extension / Script:** Misskey Manual Reload  
**Repository:** https://github.com/yomiplush/misskey-manual-reload

---

## 日本語

### 1. 収集する情報
**Misskey Manual Reload は、ユーザーの個人情報・閲覧履歴・投稿内容・認証情報・利用統計（テレメトリ）などのデータを一切収集しません。**

### 2. ローカル保存される設定情報
ユーザーが変更した設定（手動更新の ON/OFF、更新方式、感度、左右よけ UI、フェード演出の有無など）は、お使いのブラウザ内の `localStorage`（各 Misskey / Sharkey インスタンスのオリジン内、キー名 `misskey_manual_reload_settings_v1`）にのみ保存されます。これらの設定が外部サーバーへ送信されることはありません。

### 3. 通信および権限の利用目的
- **外部サーバーとの通信**: 本拡張機能・スクリプトは、外部サーバーへのリクエストを一切行いません。
- **ホスト権限なし（オンデマンド・サイト別許可）**: ブラウザ拡張機能はインストール時にホスト権限を一切要求しません。ユーザーが Misskey / Sharkey 等のサイト上でツールバーアイコンをクリックし「このサイトで有効化」を押したときに限り、そのドメイン単独のオプション権限を要求して `scripting` API でスクリプトを登録します。未許可のウェブサイトには一切アクセスしません。
- **`activeTab` / `scripting` 権限**: ツールバーのアイコンをクリックした現在のタブのドメインを確認し、ユーザーが明示的に有効化した Misskey / Sharkey ドメインに対してのみ手動更新スクリプトを登録・制御するために使用します。

### 4. 第三者への提供・販売
データを収集しないため、第三者への提供・販売・共有は一切行いません。

### 5. お問い合わせ
本プライバシーポリシーに関するご質問は、GitHub リポジトリの Issues までご連絡ください。  
https://github.com/yomiplush/misskey-manual-reload/issues

---

## English

### 1. Information We Collect
**Misskey Manual Reload does not collect, store, transmit, or sell any personal data, browsing history, Misskey content, authentication tokens, analytics, or telemetry.**

### 2. Local Preferences Storage
Your extension settings (manual mode toggle, refresh method, gesture sensitivity, hover-dodge toggle, gentle fade toggle, etc.) are stored strictly locally in your browser's `localStorage` under each Misskey/Sharkey instance origin (`misskey_manual_reload_settings_v1`). These preferences never leave your device.

### 3. Network Activity & Permissions
- **No external requests**: This extension makes zero network requests to any external or third-party servers.
- **No install-time host permissions (per-site opt-in)**: The browser extension requests zero host permissions at install time. Only when you explicitly click "Enable on this site" in the toolbar popup on a Misskey, Sharkey, or fork instance does it request optional permission for that single domain and register the manual-reload script via `chrome.scripting`. It never accesses any other website.
- **`activeTab` & `scripting` permissions**: Used only when you click the toolbar icon to identify the current tab's domain, register/unregister the manual-reload script for domains you explicitly enable, and communicate with the active tab to read/update your local preferences.

### 4. Third-Party Sharing
Because no user data is collected, no data is ever shared with or sold to third parties.

### 5. Contact
If you have any questions about this Privacy Policy, please open an issue on GitHub:  
https://github.com/yomiplush/misskey-manual-reload/issues
