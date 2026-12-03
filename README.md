# gym-map
健身房交互地图
交互式器械地图和训练记录网页，支持按部位搜索、查看器械详情、按动作记组、查询历史和导出 CSV。训练记录保存在使用者自己的浏览器里。

## 在本机预览

用浏览器打开 `dist/index.html`。需要以本地网页地址预览时，在项目目录运行 `python3 -m http.server 8765 --bind 127.0.0.1 --directory dist`，再打开 [本机预览](http://127.0.0.1:8765/)。

## 修改源码

页面源码位于 `src/`，器械资料和地图分别在 `equipment.json` 和 `floorplan.svg`。修改后运行 `node build.mjs` 生成可离线打开的 `dist/index.html`。
