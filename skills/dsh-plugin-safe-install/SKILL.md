---
name: dsh-plugin-safe-install
description: 在 DeepSeek Harness（DSH）中安全安装/测试/卸载插件时使用：候选审计、逐个安装、五级验证、干净卸载的完整流程。用户要求安装、更新、卸载 dsh 插件或评估插件安全性时加载。
whenToUse: 用户要求安装、更新、卸载 DeepSeek Harness 插件，或要求评估插件安全性/排查插件导致的启动问题时。
---

# DSH 插件安全安装与测试流程

> 来源：2026-08-16「提取并安全安装插件」会话实战沉淀（25 轮、多插件批量安装踩坑后固化）。
> 适用环境：DSH Web GUI（`~/.dsh`，活动 profile 为 `web`，CLI：`dsh plugin --profile web …`）。

## 核心原则

1. **审计先行**：任何插件安装前必须完成安全审计，审计不过不装。
2. **逐个安装**：一次只装一个，验证通过才装下一个；有问题的立即 `remove` 回滚。
3. **五级验证**：组合 → 冒烟 → 健康检查 → 全量启动 → 功能实测，逐级递进。
4. **超时/中断 ≠ 失败**：常驻进程（服务器）永不退出是正常行为，超时不是「测试没跑完」，禁止因此循环重试同一命令（本流程最大的卡死坑）。
5. **可回滚**：改动前用 dsh-doctor 打 checkpoint；验证全绿后再动下一个。
6. **改动后提醒重启**：GUI 是改动前启动的，插件变更需用户重启 `dsh web` 才生效；不要替用户重启（会中断会话）。

## 阶段 0：范围确认与权限

- 明确目标 profile（默认 `web`）与要装的插件清单；用户明确排除的插件不装。
- 安装需写入 `~/.dsh/profiles/<profile>` 与 npm/pnpm 缓存，超出工作区权限时会 EPERM——先确认/申请 `danger-full-access` 文件策略（`--dump-config` 写 cordis.yml 尤其需要）。

## 阶段 1：基线（动手前）

- 验证当前 profile 组合健康：`dsh --profile web --dump-config`（exit 0）。
- 记录改动前关键文件状态：`web\package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`cordis.*`、`settings.yaml`。
- 打回滚点：`dsh-doctor checkpoint`（返回 rollback id，如 `2026-08-16T08-42-38-684Z-c02c380b`）；升级前后各打一个。

## 阶段 2：安全审计（每个候选插件必做）

| 检查项 | 要求 |
|---|---|
| 来源与版本 | npm registry / GitHub 元数据；记录版本与 license（MIT 优先） |
| 维护者一致性 | registry 维护者与 GitHub 组织/作者一致（如 fkysly→dsh-market） |
| 生命周期脚本 | **无 install/postinstall/preinstall**（有则高度警惕；`prepack` 等仅发布时跑的可以接受） |
| 依赖树 | 零依赖/最小依赖最佳；识别原生依赖（node-pty、sharp、playwright）与传递依赖风险 |
| 代码行为 | 网络外联目的地（应只连 npm/GitHub/官方 API 等公开正规服务）、child_process 用途合法、无混淆/eval/凭据窃取 |
| 特殊来源 | git 源（npm 404）要读源码；monorepo 子包先克隆再 `link:` 安装；识别同名不同仓（如 npm dsh-browser ≠ Lum1104/dsh-browser） |
| 风险告知 | 第三方 API 外发（隐私）、大体积下载（Playwright ~150MB）、需要服务器的架构——装前告知用户 |

## 阶段 3：逐个安装 + 五级验证

```
dsh plugin --profile web add <pkg>
```

装完每个插件依次验证：

1. **组合测试**：`dsh --profile web --dump-config` → exit 0，确认补丁层（bundles）正确组合。
2. **启动冒烟**：`dsh web --help` → exit 0 无报错（真实实例化插件代码）。
3. **健康检查**：`dsh-doctor scan [--online]` → 0 error；`NON_REGISTRY_DEPENDENCY` warning（link/git 源）属预期，不是问题。
4. **全量启动**：**用 `dsh-doctor boot --profile web`**（启动探针：启动→监听端口→输出诊断→自行退出，默认 60 秒窗口）。**禁止用 `dsh web --port 0` 做启动测试**——它是常驻服务器永不退出，超时是正常行为，误判会导致反复重跑卡死。
5. **功能实测**：真实调用插件能力（看图/取色/OCR、嵌入向量、headless LLM 端到端等），不能只看启动成功。

## 阶段 4：原生依赖与构建问题

- pnpm 默认拦截构建脚本：`pnpm-workspace.yaml` 的 `allowBuilds` 加 `{node-pty: true, sharp: true}`（按需）；构建被墙（如 sharp 从 GitHub 拉 libvips）→ 用 npmmirror 镜像。
- 插件用不到的原生依赖（如 code-search 只用文本嵌入、不需要 sharp 图像处理）→ `allowBuilds: false` 跳过，验证不报错即可。
- 无 bundle patch 的插件（纯依赖）→ 需手动注册宿主层：补 `dsh.bundle.patch` 声明 + `cordis.patch.yml`，或写进 profile 的 `cordis.patch.yml`；注册后重新验证。

## 阶段 5：卸载/回滚（干净卸载）

```
dsh plugin --profile web remove <pkg>
```

清除四类残留，缺一不可：
1. `package.json` 的 dependencies 与 bundles 列表；
2. `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` / `allowBuilds` 残留条目；
3. node_modules 中的包（`pnpm install` 同步锁文件，确认锁文件零残留）；
4. 手动 patch 目录/注册条目（如 cordis.patch.yml 中的 insert）。

卸载前先评估依赖关系：插件注册的 provider 被 `settings.yaml` 引用时（如 vision-router 的 `deepseek-vision` 包装路由），先改回 base 自带 provider 再卸载，否则默认模型失效。
卸载后同样跑五级验证（组合/冒烟/scan/doctor boot）。

## 阶段 6：最终检查与收尾

- `dsh-doctor scan` 全绿；警告可修的修：`INACTIVE_PLUGIN_DEPENDENCY` → 补 bundle 声明；PEER 范围问题 → pnpm patch 修正；`NON_REGISTRY`（link/git 源）无法消除，向用户说明属预期。
- 逐个给出「已装/已验」清单 + 遗留风险点（隐私外发等）。
- 明确提醒：**重启 `dsh web` 后变更才在 GUI 生效**；如需回滚给出 checkpoint id / remove 命令。
- 大文件/临时产物（解压的会话、克隆的 repo）清理出工作区。

## 验证清单（收尾自查）

- [ ] 所有候选完成审计（无生命周期脚本、来源可信、无恶意外联）
- [ ] 每个插件：dump-config exit 0 → `dsh web --help` exit 0 → scan 0 error → doctor boot 通过 → 功能实测通过
- [ ] 未出现把常驻进程超时当失败而循环重试
- [ ] 无残留：bundles/workspace.yaml/锁文件/手动 patch 全部核对
- [ ] 用户已被告知：重启生效 + 回滚方式 + 风险点
