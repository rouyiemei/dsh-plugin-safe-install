# Contributing / 参与贡献

Thanks for considering contributing to `dsh-plugin-safe-install`!
感谢你考虑为 `dsh-plugin-safe-install` 贡献代码！

## 项目概览 / Project overview

- **插件 / Plugin**: DSH bundle 插件，安装后自动向 Agent 注册内置技能。
- **技能 / Skill**: 位于 `skills/dsh-plugin-safe-install/SKILL.md`（中英双语）。
- **入口 / Entry**: `index.js`（零依赖，`ctx.skills.registerProvider` 提供服务）。
- **测试 / Tests**: `tests/plugin.test.js`（Node 内置 test runner，无需安装依赖）。

## 本地开发 / Local development

```bash
# 1. 运行测试（无需 npm install，零依赖）
node --test tests/plugin.test.js

# 2. 语法检查
node --check index.js

# 3. 本地安装测试（按 dsh-plugin-safe-install 技能的五级验证流程）
dsh plugin --profile web add link:./dsh-plugin-safe-install
dsh --profile web --dump-config          # 组合测试
dsh web --help                           # 启动冒烟
dsh-doctor boot --profile web            # 全量启动（自启动自退出，勿用 --port 0）
dsh plugin --profile web remove dsh-plugin-safe-install   # 测完卸载，保持干净
```

## 修改技能内容 / Editing the skill

- 保持 `skills/dsh-plugin-safe-install/SKILL.md` 的 frontmatter 合法：
  - `name` 必填且为 kebab-case；
  - `description` 必填且**用双引号包裹**（含中英双语）；
  - 正文保持中英对照结构（国内外模型均可理解）。
- 修改后运行测试，双语断言会校验 frontmatter 与正文关键词。

## 提交规范 / Commit guidelines

- 一次提交只改一个逻辑单元（一个文件一个 commit 亦可）。
- Commit message 用英文，动词开头、描述「做了什么」而非「为什么」的历史流水账。
- 提交前确认测试全绿（`node --test`）。

## 发布 / Release

- 版本号遵循 [SemVer](https://semver.org/lang/zh-CN/)；发布时更新 `CHANGELOG.md`。
- 使用 git tag 标记发布版本（如 `v0.1.0`），并推送 tag。
