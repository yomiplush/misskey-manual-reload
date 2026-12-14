# Misskey Manual Reload

**Misskey（misskey.io 等）・Sharkey・Firefish・CherryPick・FoundKey・Iceshrimp などの Misskey フォーク全般**でリアルタイム自動更新を止め、**スワイプ（下に引く）・上スクロール・ドラッグ・タップ**など自分のタイミングだけでタイムラインを更新できるようにするアクセシビリティ向けブラウザアドオン＆ユーザースクリプトです。

> Accessibility browser add-on & userscript for Misskey, Sharkey, and other Misskey forks: automatically detects Misskey/fork instances (staying completely dormant on non-Misskey sites), pauses real-time timeline streaming, and lets you refresh manually at your own pace.

---

## 主な機能 / Features

- **Misskey & フォーク自動判定（任意のインスタンス対応）**
  - `misskey.io` だけでなく、**Sharkey**・Firefish・CherryPick・FoundKey・個人運用サーバーなど、あらゆる HTTPS ドメインの Misskey 系サーバーを自動検出して有効化します。
  - 一般のウェブサイト（Misskey 系以外）では完全に休止状態（UI・ジェスチャー・CSS 一切適用なし）のまま動作を妨げません。
- **タイムラインのリアルタイム更新を停止**
  - Misskey / Sharkey の WebSocket (`/streaming`) を通信レベルで制御し、`homeTimeline` / `localTimeline` / `hybridTimeline` / `globalTimeline` / `bubbleTimeline`（Sharkey 等）/ `userList` / `hashtag` / `roleTimeline` / `antenna` / `channel` および `*Timeline` チャンネルの新着ノート自動流下を止めます。
  - 通知・メンション・ドライブアップロードなどの `main` チャンネルはそのまま動作するため、投稿や通知は壊れません。
- **選べる手動更新ジェスチャー**
  - **スマホ（iOS / Android）**: 画面最上部で**下にスワイプ（プル・トゥ・リフレッシュ）**
  - **PC（マウス / トラックパッド）**: 画面最上部で**上方向にスクロール**
  - **共通**: 画面下部の操作バーの **「↻ 更新」ボタンをタップ / クリック / 下にドラッグ**、またはキーボード `Alt + R`
  - **マウスオーバーで左右によける**: PC で操作バーにマウスカーソルを重ねると反対側（右⇄左）へ移動し、下にある Misskey のボタンや投稿を隠しません（`Shift` キーを押しながらホバーすると固定したまま操作でき、設定で ON/OFF も可能です）
- **選べる更新方式**
  - **新着をそのまま反映（推奨 / Smart Flush）**: タイムラインを穏やかにフェードアウト→新着を反映→フェードインし、画面ガタつきなしで更新します。新着がない状態で連続2回操作するとページ全体を再読み込みします。
  - **ページ全体を再読み込み（Full Reload）**: 操作時に通常の `location.reload()` を実行します。
- **感覚過敏・集中維持に配慮した設定**
  - リアクション等のリアルタイム変化（`noteUpdated`）も止めるオプション
  - 新着件数バッジ（`+3` など）の非表示オプション（完全に動きのない画面にできます）
  - ジェスチャー感度（低め / 標準 / 高め）、`prefers-reduced-motion` 対応、Misskey のライト／ダークテーマ自動追従

---

## インストール方法 / Installation

### 1. iOS（Safari + Userscripts）

1. App Store から **[Userscripts](https://apps.apple.com/app/userscripts/id1463298887)**（または Stay 等）をインストールし、Safari の拡張機能で有効にします。
2. 以下のスクリプトファイルをダウンロードして、Userscripts の保存先フォルダに配置（または Safari で開いてインポート）します。
   - 👉 **[misskey-manual-reload.user.js](https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js)**
3. `https://misskey.io/` を開き直すと、右下に `⏸ 手動更新` バーが表示されます。

### 2. Android（Firefox + Tampermonkey）

1. Android 版 Firefox のアドオンから **Tampermonkey** をインストールします。
2. Firefox で以下のリンクを開きます。
   - 👉 **[misskey-manual-reload.user.js](https://raw.githubusercontent.com/yomiplush/misskey-manual-reload/main/userscript/misskey-manual-reload.user.js)**
3. Tampermonkey のインストール画面が表示されたら **「インストール」** をタップします。
4. `https://misskey.io/` を開き直すと有効になります。

### 3. PC ブラウザアドオン（Chrome / Edge / Firefox）

このリポジトリの [`extension/`](./extension) フォルダがそのまま Manifest V3 アドオンとして読み込めます。

- **Chrome / Edge / Brave**
  1. `chrome://extensions`（Edge は `edge://extensions`）を開く
  2. 右上の **「デベロッパーモード」** をオン
  3. **「パッケージ化されていない拡張機能を読み込む」** から `extension/` フォルダを選択
  4. 利用したい Misskey / Sharkey サーバーを開き、ツールバーの拡張機能アイコン → **「このサイトで有効化」** をクリック（インストール時のホスト権限不要で、選んだサイトだけ有効化されます）
- **Firefox（128以降）**
  1. `about:debugging#/runtime/this-firefox` を開く
  2. **「一時的なアドオンを読み込む」** から `extension/manifest.json` を選択

---

## リポジトリ構成 / Project Structure

```text
.
├── src/
│   └── core.js                              # 共通コア（WebSocket制御・ジェスチャー・UI）
├── userscript/
│   └── misskey-manual-reload.user.js        # iOS Userscripts / Android Firefox Tampermonkey 用
├── extension/                               # Chrome / Edge / Firefox 用 Manifest V3 アドオン
│   ├── manifest.json
│   ├── content-main.js
│   ├── content-bridge.js
│   ├── popup.html / popup.css / popup.js
│   └── icons/
├── scripts/
│   └── build.mjs                            # src/core.js から userscript と extension を生成
└── tests/
    └── core.test.mjs                        # 自動テスト（Node.js 標準 test runner）
```

## 開発・テスト / Development

Node.js 20+ のみで動作します（外部依存なし）。

```bash
npm run build   # userscript と extension/content-main.js を再生成
npm test        # ユニット・統合テストを実行
```

## プライバシー・ストア申請情報 / Privacy & Store Submission

- プライバシーポリシー: [PRIVACY.md](./PRIVACY.md)（データ収集・外部送信なし）
- Chrome Web ストア提出用テンプレート: [STORE_LISTING.md](./STORE_LISTING.md)

## License

MIT License — see [LICENSE](./LICENSE).
