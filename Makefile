.DEFAULT_GOAL := build

# Identity of the build. The source holds the public one.
UUID_NAMESPACE = tiagosantosvdl.github.io
PACKAGE = gnome-shell-extension-notification-configurator-tiagosantosvdl
PROJECT_URL = https://github.com/tiagosantosvdl/gnome-shell-extension-notification-configurator
RELEASE_URL = $(PROJECT_URL)/releases/tag/
PACKAGE_FLAGS = --zip
UUID = notification-configurator@$(UUID_NAMESPACE)

# Write the identity of the build into the built files.
define SET_IDENTITY
find $(1) -type f \( -name '*.js' -o -name '*.json' -o -name '*.ui' -o -name '*.xml' \) -exec sed -i \
	-e 's|@tiagosantosvdl\.github\.io|@$(UUID_NAMESPACE)|g' \
	-e 's|https://github\.com/tiagosantosvdl/gnome-shell-extension-notification-configurator|$(PROJECT_URL)|g' {} +
glib-compile-schemas --strict $(1)/schemas
endef

.PHONY: build check test lint lint-fix release install clean

build:
	bash scripts/cli build
	$(call SET_IDENTITY,_build)

check:
	npm run check
	glib-compile-schemas --strict --dry-run schemas
	$(MAKE) test

# At most 1 GB per process and 5 minutes; tests/js_test.py has its own, shorter limit.
test:
	prlimit --data=1073741824 timeout --kill-after=10 300 python3 -B -m unittest discover -s tests -p '*test.py'

lint:
	npx eslint .

lint-fix:
	npx eslint --fix .

release: build
	python3 scripts/package-release.py --build-dir _build --uuid $(UUID) --package $(PACKAGE) \
		--url $(PROJECT_URL) --release-url $(RELEASE_URL) $(PACKAGE_FLAGS)

install: build
	mkdir -p "$(HOME)/.local/share/gnome-shell/extensions/$(UUID)"
	cp -r _build/. "$(HOME)/.local/share/gnome-shell/extensions/$(UUID)/"

clean:
	rm -rf _build dist

# Settings of a checkout that builds with another identity. Last, so that they win and
# the default target stays the same.
-include .gitlab/internal.mk
