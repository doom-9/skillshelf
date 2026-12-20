NSH_BIN ?= $(if $(wildcard $(HOME)/.nsh/bin/nsh),$(HOME)/.nsh/bin/nsh,nsh)
export NSH_BIN

.PHONY: help setup dev sample core core-build build package clean check typecheck test \
        ui-check ui-test ui-test-mac test-node docs-sync docs-check verify-mac verify-dmg \
        verify-upgrade verify-clients test-native

help:
	@printf '%s\n' \
	  'make setup          安装 packages 依赖并检查 NSH 工程' \
	  'make sample         热更新模拟数据界面，无需 Node.js' \
	  'make core           单独运行只读引擎，通过标准输入接收 JSON-RPC' \
	  'make core-build     编译引擎和协议到 packages/dist' \
	  'make dev            构建并打开完整应用，使用本机技能库' \
	  'make check          检查文档、类型并运行 Node 和 NSH 测试' \
	  'make build          构建 build/desktop/SkillShelf Preview.app' \
	  'make package        构建应用及 dist/ 下的 DMG 和校验文件' \
	  'make clean          清理临时输出，保留应用、DMG 和原生编译缓存'

setup:
	pnpm --dir packages install --frozen-lockfile --ignore-scripts
	$(MAKE) ui-check

dev build package:
	node scripts/desktop.mts $@

core:
	@pnpm --dir packages --silent dev

core-build:
	pnpm --dir packages build

sample:
	cd apps/desktop && "$(NSH_BIN)" run --auto-reload

ui-check:
	cd apps/desktop && "$(NSH_BIN)" check

ui-test ui-test-mac:
	mkdir -p apps/desktop/.nsh/screenshots
	cd apps/desktop && "$(NSH_BIN)" test $(if $(filter ui-test-mac,$@),--target macos --headless)

typecheck: ui-check
	pnpm --dir packages typecheck
	pnpm --dir packages typecheck:scripts

test-node:
	pnpm --dir packages test
	node --test scripts/*.test.mts

test: test-node ui-test

check: docs-check typecheck test

docs-sync:
	node scripts/handoff.mts --write

docs-check:
	node scripts/handoff.mts

test-native:
	cargo +1.100.1 test --locked --manifest-path apps/desktop/ext/skillshelf-native/Cargo.toml -- --include-ignored

verify-mac:
	node scripts/verify-desktop.mts --isolated

verify-dmg:
	cargo +1.100.1 test --locked --manifest-path scripts/dmg-layout/Cargo.toml --target-dir build/dmg-layout
	node scripts/verify-desktop.mts --dmg --isolated

verify-upgrade:
	node scripts/verify-upgrade.mts

verify-clients:
	node scripts/verify-clients.mts

clean:
	node scripts/clean.mts
