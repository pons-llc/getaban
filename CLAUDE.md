# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## プロジェクト概要

kintone プラグイン **GETABAN** と押印画像保管アプリのカスタマイズコード。レコード詳細画面に押印ボタンを追加し、ハンコ画像をグリッド状のセルに配置してキャンバスとして保存する。

## コマンド

```bash
npm test              # テスト実行
npm run test:watch    # ウォッチモードでテスト実行
npm run lint:quick    # 構文チェック（node --check）
```

単一テストの実行:

```bash
npx jest tests/getaban-core.test.js
```

## アーキテクチャ

### ソースコード構成

```
src/
  common/getaban-core.js    # 共有ロジック（UMDモジュール）
  plugin/config.js          # プラグイン設定画面スクリプト
  plugin/desktop.js         # プラグイン本体スクリプト（レコード詳細画面）
  storage-app/customize.js  # 押印画像保管アプリのカスタマイズ

plugin/                     # kintone にアップロードする成果物
  manifest.json
  config/  → config.html, config.js, config.css, getaban-core.js
  desktop/ → desktop.js, desktop.css, getaban-core.js
```

**`plugin/` は手動で管理されるデプロイ用ディレクトリ**。`src/common/getaban-core.js` は `plugin/config/` と `plugin/desktop/` の両方に手動コピーされる（ビルドスクリプトなし）。

### getaban-core.js（UMDモジュール）

Node.js（テスト用）とブラウザ（kintone 上）の両環境で動作する。ブラウザでは `window.GETABAN_CORE` として公開される。

主な関数:
- `normalizeConfig(rawConfig)` — プラグイン設定を正規化（行・列数クランプ、タイトル補完）
- `validateConfig(rawConfig)` — 設定の妥当性検証（エラー配列を返す）
- `createGrid(rawConfig)` — グリッドセルオブジェクトの生成
- `createStampPlacement(cell, width, height, grid, scale, bowAngle)` — セル中心座標・サイズ・回転角を計算
- `buildStorageRecordUpdate(record, fieldCodes)` — 押印画像保管アプリの managed フィールド更新ペイロード生成

### 2アプリ構成

1. **押印画像保管アプリ**（`src/storage-app/customize.js`）
   - フィールドコード: `stamp_user`（ユーザー選択）, `stamp_image`（添付ファイル）, `stamp_file_key`（文字列）, `stamp_user_code`（文字列）
   - submit.success イベントで `stamp_file_key` / `stamp_user_code` を自動書き込み
   - 一覧画面に「押印画像情報を補完」ボタンを表示（未補完レコードの一括更新）

2. **GETABAN プラグイン適用アプリ**（`src/plugin/desktop.js`）
   - `app.record.detail.show` でヘッダーに「押印」ボタンを追加
   - モーダル内の Canvas（960×640）にグリッドを描画し、ハンコ画像を重ねる
   - 保存時: Canvas → PNG Blob → kintone ファイルアップロード → レコードの FILE フィールド更新

### プラグイン設定（`src/plugin/config.js`）

設定保存時に `kintone.api` で保存先フィールドの存在を確認し、なければ REST API でフィールドを自動作成してデプロイする。

## kintone API リファレンス

`docs.md` は cybozu.dev の公式ドキュメントへの索引。URL は `https://cybozu.dev/ja/kintone/docs/` + 行末の suffix で構成される。
