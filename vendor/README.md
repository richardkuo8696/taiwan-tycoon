# 第三方程式

| 檔案 | 來源 | 授權 |
| --- | --- | --- |
| `three.bundle.min.js` | three 0.188.0 | MIT，見 `three.LICENSE` |
| `peerjs.min.js` | peerjs 1.5.5（`dist/peerjs.min.js`） | MIT，見 `peerjs.LICENSE` |

重建 three：

```sh
npm install --no-save three@0.188.0 esbuild
npx esbuild tools/three-entry.js --bundle --minify --format=esm --legal-comments=inline --outfile=vendor/three.bundle.min.js
```
