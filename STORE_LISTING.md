# Chrome Web Store Submission Guide

Chrome Web ストアのデベロッパーダッシュボードへ提出する際の入力用テンプレートです。

---

## 1. Upload Package
- Release の **`misskey-manual-reload-chrome-v*.zip`**（最新版）をアップロードしてください（ルートに `manifest.json`、`_locales/en`, `_locales/ja`, `icons/icon{16,32,48,128}.png` が含まれています）。

## 2. Privacy Practices（プライバシーに関する取り組み）

### Single Purpose（単一用途の説明）
> Pause real-time timeline streaming updates on Misskey, Sharkey, and other Misskey forks, letting users manually refresh the timeline via swipe/pull, scroll, drag, or click for reading comfort and accessibility.

### Permission Justifications（権限の理由）
- **`activeTab`**:
  > Used only when the user clicks the extension toolbar icon to inspect the active tab's hostname and communicate with an enabled Misskey/Sharkey tab to read/update preferences or trigger a manual refresh.
- **`scripting`**:
  > Used to dynamically register and unregister the extension's local content scripts (`content-main.js` and `content-bridge.js`) only for the specific Misskey, Sharkey, or fork domain that the user explicitly enables via the popup button. No install-time host permissions are requested.
- **Host permissions**:
  > None required at install time (`optional_host_permissions` is used strictly per-domain when the user clicks "Enable on this site").
- **Remote code**:
  > **No, I am not using remote code.**（すべてのコードがパッケージ内に含まれており、外部スクリプトや `eval` は一切使用していません。）

### Data Usage Certifications（データ使用の宣言）
- すべてのデータ収集チェックボックスは **未選択（収集しない）**。
- 以下の 3 つの誓約（Limited Use）にチェック。
- **Privacy Policy URL**:
  `https://github.com/yomiplush/misskey-manual-reload/blob/main/PRIVACY.md`

---

## 3. Store Listing（ストア掲載情報）

### Category
- **Accessibility**（ユーザー補助）

### Japanese（日本語）
- **タイトル**: `Misskey Manual Reload`
- **概要（132文字以内）**:
  `misskey.io のリアルタイム更新を止め、スワイプ・上スクロール・ドラッグ等で自分のタイミングで手動更新できるアクセシビリティ拡張機能です。`
- **詳細説明**:
  ```text
  misskey.io のタイムラインがリアルタイムに流れ続けて読みづらい・気が散る方のためのアクセシビリティ拡張機能です。

  【主な機能】
  ・タイムラインのリアルタイム自動更新を停止（ホーム / ローカル / ソーシャル / グローバル / リスト / アンテナ / チャンネル等に対応）
  ・通知やメンション、ファイルアップロードなどの基本機能（main チャンネル）はそのまま維持
  ・最上部での上スクロール、下スワイプ、操作バーのボタンクリック／ドラッグ、または Alt+R で自分の好きなタイミングだけ手動更新
  ・更新時はタイムラインのノート一覧だけをやさしくフェードして反映（ページ全体が点滅しません）
  ・操作バーにマウスオーバーすると左右によけるため、下のボタンや投稿を隠しません（Shift キーを押しながらで固定操作可能）
  ・リアクション等のリアルタイム変化も止めるオプション、新着件数バッジの非表示オプション、感度調整、OS の「視差効果を減らす」対応

  【プライバシー】
  個人データや閲覧履歴の収集・外部送信は一切行いません。設定はすべてブラウザ内（localStorage）にのみ保存されます。
  ```

### English
- **Title**: `Misskey Manual Reload`
- **Summary (max 132 chars)**:
  `Pause real-time timeline updates on Misskey.io and refresh manually via pull, scroll, drag, or click. Built for accessibility.`
- **Detailed Description**:
  ```text
  An accessibility extension for misskey.io designed for neurodivergent users and anyone who prefers a calm, static reading experience without involuntary timeline movement.

  Features:
  - Pauses real-time timeline streaming updates (Home, Local, Social/Hybrid, Global, Lists, Antennas, Channels, Hashtags) while keeping notifications and uploads working normally.
  - Refresh strictly on your own terms: scroll up at the top, pull/swipe down, click or drag the refresh control, or press Alt+R.
  - Gentle timeline-only fade transition when applying new notes (respects prefers-reduced-motion).
  - Floating control bar automatically moves to the opposite side (left/right) on mouse hover so it never blocks Misskey UI underneath (hold Shift to pin).
  - Optional toggles to pause live reaction updates, hide the pending note counter for a 100% static view, adjust gesture sensitivity, or use full page reload.

  Privacy:
  Zero data collection, zero analytics, and zero external network requests. All preferences are stored locally in your browser.
  ```

---

## 4. ストア申請前にユーザー側で用意するもの
- スクリーンショット（1280×800 または 640×400 の PNG/JPEG、1枚以上）
- 必要に応じてプロモーションタイル画像（440×280）
