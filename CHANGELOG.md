# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/lang/zh-CN/).

## [0.1.0] - 2026-08-16

### Added

- 插件本体 / Plugin core
  - DSH bundle 插件形态：`dsh.bundle.patch` 声明 + `cordis.patch.yml` 自动挂载，`dsh plugin add github:rouyiemei/dsh-plugin-safe-install` 一条命令完成安装。
  - 零运行时依赖、零生命周期脚本、零网络访问（仅在本地读取自身 `skills/` 目录）。
- 内置技能 / Built-in skill
  - `dsh-plugin-safe-install`：六阶段安全安装流程（范围确认 → 基线 → 安全审计 → 逐个安装+五级验证 → 原生依赖处理 → 干净卸载/收尾）+ 验证清单。
  - 中英双语正文与 frontmatter，国内外模型均可直接理解执行。
- 文档 / Docs
  - 中英双语 README（`README.md` / `README.en.md`），含作者小白视角的经历分享。
  - 单元测试 5 例（frontmatter 解析、bundle/flat 目录扫描、缺失目录容错、provider 注册链路）。

[0.1.0]: https://github.com/rouyiemei/dsh-plugin-safe-install/releases/tag/v0.1.0
