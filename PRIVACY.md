# Privacy Policy / プライバシーポリシー

**Last updated / 最終更新日:** 2026-12-14  
**Extension / Script:** Misskey Manual Reload  
**Repository:** https://github.com/yomiplush/misskey-manual-reload

---

## 日本語

### 1. 収集する情報
**Misskey Manual Reload は、ユーザーの個人情報・閲覧履歴・投稿内容・認証情報・利用統計（テレメトリ）などのデータを一切収集しません。**

### 2. ローカル保存される設定情報
ユーザーが変更した設定（手動更新の ON/OFF、更新方式、感度、左右よけ UI、フェード演出の有無など）は、お使いのブラウザ内の `localStorage`（`https://misskey.io` オリジン内、キー名 `misskey_manual_reload_settings_v1`）にのみ保存されます。これらの設定が外部サーバーへ送信されることはありません。

### 3. 通信および権限の利用目的
- **外部サーバーとの通信**: 本拡張機能・スクリプトは、外部サーバーへのリクエストを一切行いません。
- **WebSocket 制御**: `https://misskey.io/*` 上で Misskey 本来の `/streaming` WebSocket 通信をブラウザ内でのみ一時保留し、ユーザーの手動操作（スワイプ・スクロール・クリック等）でタイムラインへ反映します。通信内容を外部へ送信・記録することはありません。
- **`activeTab` 権限**: ツールバーの拡張機能アイコンをクリックした際、現在開いている `misskey.io` タブの設定状態を取得・変更および手動更新を実行するためだけに使用します。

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
Your extension settings (manual mode toggle, refresh method, gesture sensitivity, hover-dodge toggle, gentle fade toggle, etc.) are stored strictly locally in your browser's `localStorage` under the `https://misskey.io` origin (`misskey_manual_reload_settings_v1`). These preferences never leave your device.

### 3. Network Activity & Permissions
- **No external requests**: This extension makes zero network requests to any external or third-party servers.
- **Local WebSocket buffering**: On `https://misskey.io/*`, the extension locally buffers incoming timeline `note` events on Misskey's existing `/streaming` WebSocket inside the tab until you trigger a manual refresh. No message content is logged or transmitted anywhere.
- **`activeTab` permission**: Used exclusively when you click the extension toolbar icon to read/update your preferences or trigger a manual refresh on the currently active `misskey.io` tab.
- **Host scope (`https://misskey.io/*`)**: Content scripts run strictly on `https://misskey.io/*` and do not access any other websites.

### 4. Third-Party Sharing
Because no user data is collected, no data is ever shared with or sold to third parties.

### 5. Contact
If you have any questions about this Privacy Policy, please open an issue on GitHub:  
https://github.com/yomiplush/misskey-manual-reload/issues
