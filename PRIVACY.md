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
- **対応サイトの自動判定と WebSocket 制御**: Misskey や Sharkey などの分散型 SNS（Fediverse）は任意のドメインで運用されているため、`https://*/*` で読み込みますが、Misskey / Sharkey 系のインスタンス（アプリ要素や `/streaming` WebSocket プロトコル）を検出した場合にのみ有効化されます。非対応の一般ウェブサイトでは UI・ジェスチャー・通信のいずれにも一切干渉しません。
- **`activeTab` 権限**: ツールバーの拡張機能アイコンをクリックした際、現在開いている Misskey / Sharkey タブの設定状態を取得・変更および手動更新を実行するためだけに使用します。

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
- **Misskey / Fork auto-detection & local WebSocket buffering**: Because Misskey, Sharkey, Firefish, CherryPick, and other Fediverse forks are self-hosted on arbitrary HTTPS domains, content scripts match `https://*/*` but remain completely dormant on non-Misskey websites. Features activate only after detecting a Misskey/fork instance (via app markers or its `/streaming` WebSocket protocol), locally buffering timeline `note` events until you manually refresh.
- **`activeTab` permission**: Used exclusively when you click the extension toolbar icon to read/update your preferences or trigger a manual refresh on the currently active Misskey/Sharkey tab.

### 4. Third-Party Sharing
Because no user data is collected, no data is ever shared with or sold to third parties.

### 5. Contact
If you have any questions about this Privacy Policy, please open an issue on GitHub:  
https://github.com/yomiplush/misskey-manual-reload/issues
