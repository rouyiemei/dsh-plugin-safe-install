---
name: dsh-plugin-safe-install
description: "在 DeepSeek Harness（DSH）中安全安装/测试/卸载插件时使用：候选审计、逐个安装、五级验证、干净卸载的完整流程。Use when safely installing/testing/uninstalling DeepSeek Harness (DSH) plugins: candidate audit, one-by-one installation, five-level verification, clean uninstall."
whenToUse: 用户要求安装、更新、卸载 DeepSeek Harness 插件，或要求评估插件安全性/排查插件导致的启动问题时。When the user asks to install, update, or uninstall a DSH plugin, or to assess plugin safety / troubleshoot startup problems caused by plugins.
---

# DSH 插件安全安装与测试流程 / Safe DSH Plugin Installation & Testing Workflow

> 来源：2026-08-16「提取并安全安装插件」会话实战沉淀（25 轮、多插件批量安装踩坑后固化）。
> Origin: distilled from the 2026-08-16 "extract and safely install plugins" session (25 turns of real failures while batch-installing plugins).
> 适用环境 / Environment: DSH Web GUI（`~/.dsh`，活动 profile 为 `web`，CLI：`dsh plugin --profile web …`）。

## 核心原则 / Core Principles

1. **审计先行 / Audit first**：任何插件安装前必须完成安全审计，审计不过不装。Every candidate must pass a security audit before installation; never install an unaudited plugin.
2. **逐个安装 / One at a time**：一次只装一个，验证通过才装下一个；有问题的立即 `remove` 回滚。Install exactly one plugin, verify it fully, then move on; immediately `remove` on any problem.
3. **五级验证 / Five-level verification**：组合 → 冒烟 → 健康检查 → 全量启动 → 功能实测，逐级递进。Compose → smoke → health scan → full boot → functional test, in that order.
4. **超时/中断 ≠ 失败 / Timeout ≠ failure**：常驻进程（服务器）永不退出是正常行为，超时不是「测试没跑完」，禁止因此循环重试同一命令（本流程最大的卡死坑）。A long-running server never exits on its own — that is normal, not "the test didn't finish". Never loop-retry the same command because of a timeout (this is the #1 hang trap in this workflow).
5. **可回滚 / Rollback-ready**：改动前用 dsh-doctor 打 checkpoint；验证全绿后再动下一个。Create a dsh-doctor checkpoint before every change; only proceed after everything is green.
6. **改动后提醒重启 / Remind to restart**：GUI 是改动前启动的，插件变更需用户重启 `dsh web` 才生效；不要替用户重启（会中断会话）。The running GUI predates your changes; plugin changes need a `dsh web` restart to take effect. Never restart it yourself (it would kill the user's session).

## 阶段 0：范围确认与权限 / Phase 0: Scope & Permissions

- 明确目标 profile（默认 `web`）与要装的插件清单；用户明确排除的插件不装。Confirm the target profile (default `web`) and the exact plugin list; never install plugins the user explicitly excluded.
- 安装需写入 `~/.dsh/profiles/<profile>` 与 npm/pnpm 缓存，超出工作区权限时会 EPERM——先确认/申请 `danger-full-access` 文件策略（`--dump-config` 写 cordis.yml 尤其需要）。Installing writes to `~/.dsh/profiles/<profile>` and npm/pnpm caches; under a workspace-only sandbox this fails with EPERM (notably `--dump-config` writing cordis.yml). Confirm/request the `danger-full-access` file policy first.

## 阶段 1：基线 / Phase 1: Baseline (before touching anything)

- 验证当前 profile 组合健康：`dsh --profile web --dump-config`（exit 0）。Verify the current profile composes: `dsh --profile web --dump-config` (exit 0).
- 记录改动前关键文件状态：`web\package.json`、`pnpm-workspace.yaml`、`pnpm-lock.yaml`、`cordis.*`、`settings.yaml`。Record the pre-change state of `web\package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `cordis.*`, `settings.yaml`.
- 打回滚点：`dsh-doctor checkpoint`（返回 rollback id，如 `2026-08-16T08-42-38-684Z-c02c380b`）；升级前后各打一个。Create a rollback point: `dsh-doctor checkpoint` (returns a rollback id); take one before and after each upgrade.

## 阶段 2：安全审计 / Phase 2: Security Audit (mandatory per candidate)

| 检查项 / Check | 要求 / Requirement |
|---|---|
| 来源与版本 / Source & version | npm registry / GitHub 元数据；记录版本与 license（MIT 优先）。npm registry / GitHub metadata; note version and license (MIT preferred). |
| 维护者一致性 / Maintainer trust | registry 维护者与 GitHub 组织/作者一致（如 fkysly→dsh-market）。Registry maintainer must match the GitHub org/author (e.g. fkysly→dsh-market). |
| 生命周期脚本 / Lifecycle scripts | **无 install/postinstall/preinstall**（有则高度警惕；`prepack` 等仅发布时跑的可以接受）。**No install/postinstall/preinstall** (high suspicion if present; `prepack`-style publish-only scripts are acceptable). |
| 依赖树 / Dependency tree | 零依赖/最小依赖最佳；识别原生依赖（node-pty、sharp、playwright）与传递依赖风险。Zero/minimal deps preferred; identify native deps (node-pty, sharp, playwright) and transitive risks. |
| 代码行为 / Code behavior | 网络外联目的地（应只连 npm/GitHub/官方 API 等公开正规服务）、child_process 用途合法、无混淆/eval/凭据窃取。Network endpoints must be public/legit (npm, GitHub, official APIs); child_process usage legitimate; no obfuscation/eval/credential theft. |
| 特殊来源 / Special sources | git 源（npm 404）要读源码；monorepo 子包先克隆再 `link:` 安装；识别同名不同仓（如 npm dsh-browser ≠ Lum1104/dsh-browser）。git sources (npm 404) need source review; monorepo subpackages: clone then install via `link:`; watch for same-name different-repo traps. |
| 风险告知 / Disclose risks | 第三方 API 外发（隐私）、大体积下载（Playwright ~150MB）、需要服务器的架构——装前告知用户。Third-party API uploads (privacy), huge downloads (Playwright ~150MB), server-required architectures — disclose before installing. |

## 阶段 3：逐个安装 + 五级验证 / Phase 3: One-by-One Install + Five-Level Verification

```
dsh plugin --profile web add <pkg>
```

装完每个插件依次验证 / After each install, verify in order:

1. **组合测试 / Compose**: `dsh --profile web --dump-config` → exit 0，确认补丁层（bundles）正确组合。Confirm the bundle patch layers compose correctly.
2. **启动冒烟 / Boot smoke**: `dsh web --help` → exit 0 无报错（真实实例化插件代码）。Exit 0 with no errors (actually instantiates plugin code).
3. **健康检查 / Health scan**: `dsh-doctor scan [--online]` → 0 error；`NON_REGISTRY_DEPENDENCY` warning（link/git 源）属预期，不是问题。0 errors; `NON_REGISTRY_DEPENDENCY` warnings for link/git sources are expected, not problems.
4. **全量启动 / Full boot**: **用 `dsh-doctor boot --profile web`**（启动探针：启动→监听端口→输出诊断→自行退出，默认 60 秒窗口）。**Use `dsh-doctor boot --profile web`** (a probe that starts, listens, diagnoses, and exits by itself, default 60s window). **禁止用 `dsh web --port 0` 做启动测试** / **Never use `dsh web --port 0` as a boot test**——它是常驻服务器永不退出，超时是正常行为，误判会导致反复重跑卡死。It never exits; a timeout is normal and misreading it causes endless hang-retries.
5. **功能实测 / Functional test**: 真实调用插件能力（看图/取色/OCR、嵌入向量、headless LLM 端到端等），不能只看启动成功。Exercise the plugin's real capability (vision/OCR, embeddings, headless LLM end-to-end, etc.) — startup success alone is not enough.

## 阶段 4：原生依赖与构建问题 / Phase 4: Native Dependencies & Build Issues

- pnpm 默认拦截构建脚本：`pnpm-workspace.yaml` 的 `allowBuilds` 加 `{node-pty: true, sharp: true}`（按需）；构建被墙（如 sharp 从 GitHub 拉 libvips）→ 用 npmmirror 镜像。pnpm blocks build scripts by default: add `allowBuilds: {node-pty: true, sharp: true}` to `pnpm-workspace.yaml` as needed; blocked downloads (e.g. sharp fetching libvips from GitHub) → use the npmmirror registry.
- 插件用不到的原生依赖（如 code-search 只用文本嵌入、不需要 sharp 图像处理）→ `allowBuilds: false` 跳过，验证不报错即可。If the plugin doesn't need a native dep (e.g. code-search only uses text embeddings, not sharp image processing) → set `allowBuilds: false` and verify it doesn't error.
- 无 bundle patch 的插件（纯依赖）→ 需手动注册宿主层：补 `dsh.bundle.patch` 声明 + `cordis.patch.yml`，或写进 profile 的 `cordis.patch.yml`；注册后重新验证。Plugins without a bundle patch (pure deps) need manual host registration: add a `dsh.bundle.patch` declaration + `cordis.patch.yml`, or wire into the profile's `cordis.patch.yml`; re-verify afterwards.

## 阶段 5：卸载/回滚 / Phase 5: Clean Uninstall / Rollback

```
dsh plugin --profile web remove <pkg>
```

清除四类残留，缺一不可 / Remove ALL four kinds of residue:

1. `package.json` 的 dependencies 与 bundles 列表 / dependencies & bundles entries in `package.json`;
2. `pnpm-workspace.yaml` 的 `minimumReleaseAgeExclude` / `allowBuilds` 残留条目 / stale `minimumReleaseAgeExclude` / `allowBuilds` entries;
3. node_modules 中的包（`pnpm install` 同步锁文件，确认锁文件零残留）/ the package in node_modules (run `pnpm install` to sync the lockfile; verify zero lockfile residue);
4. 手动 patch 目录/注册条目（如 cordis.patch.yml 中的 insert）/ manual patch dirs & registration entries (e.g. `insert` rows in cordis.patch.yml).

卸载前先评估依赖关系：插件注册的 provider 被 `settings.yaml` 引用时（如 vision-router 的 `deepseek-vision` 包装路由），先改回 base 自带 provider 再卸载，否则默认模型失效。Before uninstalling, check dependencies: if the plugin's provider is referenced in `settings.yaml` (e.g. vision-router's `deepseek-vision` wrapper route), switch back to a base provider first or the default model breaks.
卸载后同样跑五级验证（组合/冒烟/scan/doctor boot）。Run the same five-level verification after uninstalling.

## 阶段 6：最终检查与收尾 / Phase 6: Final Check & Wrap-Up

- `dsh-doctor scan` 全绿；警告可修的修：`INACTIVE_PLUGIN_DEPENDENCY` → 补 bundle 声明；PEER 范围问题 → pnpm patch 修正；`NON_REGISTRY`（link/git 源）无法消除，向用户说明属预期。Get `dsh-doctor scan` fully green; fix fixable warnings (`INACTIVE_PLUGIN_DEPENDENCY` → add bundle declaration; PEER range → pnpm patch); `NON_REGISTRY` (link/git sources) can't be eliminated — explain it's expected.
- 逐个给出「已装/已验」清单 + 遗留风险点（隐私外发等）。Report a per-plugin installed/verified list + residual risks (privacy uploads etc.).
- 明确提醒：**重启 `dsh web` 后变更才在 GUI 生效**；如需回滚给出 checkpoint id / remove 命令。Remind: changes only take effect in the GUI after a **`dsh web` restart**; provide checkpoint id / remove command for rollback.
- 大文件/临时产物（解压的会话、克隆的 repo）清理出工作区。Clean large/temporary artifacts (extracted sessions, cloned repos) out of the workspace.

## 验证清单 / Verification Checklist

- [ ] 所有候选完成审计（无生命周期脚本、来源可信、无恶意外联）/ All candidates audited (no lifecycle scripts, trusted source, no malicious egress)
- [ ] 每个插件：dump-config exit 0 → `dsh web --help` exit 0 → scan 0 error → doctor boot 通过 → 功能实测通过 / Per plugin: dump-config exit 0 → `dsh web --help` exit 0 → scan 0 errors → doctor boot passed → functional test passed
- [ ] 未出现把常驻进程超时当失败而循环重试 / No loop-retrying caused by mistaking a long-running process timeout for failure
- [ ] 无残留：bundles/workspace.yaml/锁文件/手动 patch 全部核对 / No residue: bundles, workspace.yaml, lockfile, manual patches all verified
- [ ] 用户已被告知：重启生效 + 回滚方式 + 风险点 / User informed: restart to apply + rollback path + risk points
