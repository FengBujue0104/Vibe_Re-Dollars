# 重新打包 VibeRD.exe

需要 Node 22+ 环境,依赖已列入 package.json devDependencies。

```bash
# 在主项目根目录
node scripts/build-sea.mjs
```

产物:`release/VibeRD.exe`(单文件 ~85MB,前端已嵌入)

调试:`VIBE_NO_BROWSER=1 VIBE_NO_ALIVE=1 VibeRD.exe`(不自动启浏览器/保活日志静默)
