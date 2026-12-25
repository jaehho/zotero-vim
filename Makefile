# zotero-vim - vim keys in Zotero's reader (fork of Alex Fink's Vim Mode).

REPO := jaehho/zotero-vim
VERSION := $(shell jq -r .version manifest.json)
XPI := build/zotero-vim-$(VERSION).xpi

.PHONY: help xpi test check release clean

help:            ## this list
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) \
	  | sed 's/:.*## /\t/' | expand -t18

xpi: $(XPI)      ## build the plugin into build/

$(XPI): manifest.json bootstrap.js $(shell find content icons -type f)
	./build.sh >/dev/null
	mkdir -p build
	mv zotero-vim.xpi $@

test:            ## upstream's node checks (build.sh runs them before it zips)
	./build.sh >/dev/null
	rm -f zotero-vim.xpi

check: test      ## node checks + the live suite in an isolated, headless Zotero
	scripts/live-test.sh

UPDATE = .applications.zotero as $$z | {addons: {($$z.id): {updates: [{version, update_link: $$link, update_hash: $$hash, applications: {zotero: ($$z | {strict_min_version, strict_max_version})}}]}}}

build/updates.json: $(XPI)
	jq --arg link "https://github.com/$(REPO)/releases/download/v$(VERSION)/$(notdir $(XPI))" \
	  --arg hash "sha256:$$(sha256sum $(XPI) | cut -d' ' -f1)" \
	  '$(UPDATE)' manifest.json > $@

release: build/updates.json  ## tag v$(VERSION) and publish it as a GitHub release
	@git diff --quiet HEAD || { echo "commit first: the .xpi is built from the tree"; exit 1; }
	git tag v$(VERSION)
	git push origin main v$(VERSION)
	gh release create v$(VERSION) --verify-tag --title v$(VERSION) --notes-file docs/releases/v$(VERSION).md $(XPI) build/updates.json

clean:
	rm -rf build zotero-vim.xpi
