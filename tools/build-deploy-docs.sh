#!/usr/bin/env bash
set -euo pipefail

ACTION="${1:-all}"
DOCS_DIST="${DOCS_DIST:-dist/apps/tailng-ui/docs/browser}"
DOCS_ASSETS_DIR="${DOCS_ASSETS_DIR:-${DOCS_DIST}/assets}"
DOCS_BUILD_SCRIPT="${DOCS_BUILD_SCRIPT:-build:docs}"
DOCS_PRERENDER_SCRIPT="${DOCS_PRERENDER_SCRIPT:-prerender:docs}"
DOCS_VERIFY_SCRIPT="${DOCS_VERIFY_SCRIPT:-verify:ownable-contracts}"
DOCS_WRANGLER_CONFIG="${DOCS_WRANGLER_CONFIG:-wrangler.docs.jsonc}"
DOCS_RELEASE_BRANCH="${DOCS_RELEASE_BRANCH:-${GITHUB_REF_NAME:-}}"
CF_DOCS_WORKER_NAME="${CF_DOCS_WORKER_NAME:-${CF_DOCS_PROJECT_NAME:-${CF_PAGES_PROJECT_NAME:-}}}"
REQUIRED_NODE_MAJOR="${REQUIRED_NODE_MAJOR:-22}"
REQUIRED_NODE_MINOR="${REQUIRED_NODE_MINOR:-19}"

export DOCS_DIST

usage() {
  cat <<'EOF'
Usage: ./tools/build-deploy-docs.sh [all|build|deploy]

  all     Verify, build, prerender, and deploy the docs (default).
  build   Verify, build, and prerender without deploying.
  deploy  Deploy the existing build without rebuilding it.
EOF
}

fail() {
  echo "Error: $*" >&2
  exit 1
}

ensure_node_version() {
  local node_version
  local node_major
  local node_minor

  node_version="$(node -v 2>/dev/null || true)"
  node_major="${node_version#v}"
  node_minor="${node_major#*.}"
  node_major="${node_major%%.*}"
  node_minor="${node_minor%%.*}"

  if [ "${node_major}" = "${REQUIRED_NODE_MAJOR}" ] && [ "${node_minor:-0}" -ge "${REQUIRED_NODE_MINOR}" ]; then
    return
  fi

  if [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
    # shellcheck source=/dev/null
    . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
    nvm use "${REQUIRED_NODE_MAJOR}"

    node_version="$(node -v 2>/dev/null || true)"
    node_major="${node_version#v}"
    node_minor="${node_major#*.}"
    node_major="${node_major%%.*}"
    node_minor="${node_minor%%.*}"

    if [ "${node_major}" = "${REQUIRED_NODE_MAJOR}" ] && [ "${node_minor:-0}" -ge "${REQUIRED_NODE_MINOR}" ]; then
      return
    fi
  fi

  fail "Node.js ${REQUIRED_NODE_MAJOR}.${REQUIRED_NODE_MINOR}.0 or later in ${REQUIRED_NODE_MAJOR}.x is required for Wrangler. Current version: ${node_version:-not found}. Run: nvm use ${REQUIRED_NODE_MAJOR}"
}

resolve_release_branch() {
  if [ -n "${DOCS_RELEASE_BRANCH}" ]; then
    return
  fi

  DOCS_RELEASE_BRANCH="$(git branch --show-current)"
  if [ -z "${DOCS_RELEASE_BRANCH}" ]; then
    DOCS_RELEASE_BRANCH="local"
  fi
}

validate_build_output() {
  local javascript_file

  [ -d "${DOCS_DIST}" ] || fail "Docs output directory does not exist: ${DOCS_DIST}. Run the build action first."
  [ -f "${DOCS_DIST}/index.html" ] || fail "Docs output is missing ${DOCS_DIST}/index.html. Run the build action first."
  [ -f "${DOCS_DIST}/_headers" ] || fail "Docs output is missing ${DOCS_DIST}/_headers. Run the build action first."

  javascript_file="$(find "${DOCS_DIST}" -maxdepth 1 -type f -name '*.js' -print -quit)"
  [ -n "${javascript_file}" ] || fail "Docs output does not contain a generated JavaScript bundle: ${DOCS_DIST}"
}

write_release_info() {
  local release_date_time

  resolve_release_branch
  release_date_time="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

  mkdir -p "${DOCS_ASSETS_DIR}"
  {
    echo "release date and time = '${release_date_time}'"
    echo "branch=${DOCS_RELEASE_BRANCH}"
    echo "commit=$(git rev-parse --short HEAD)"
    echo "time=${release_date_time}"
  } > "${DOCS_ASSETS_DIR}/info.txt"
}

build_docs() {
  echo "Building docs from $(git rev-parse --short HEAD)"
  pnpm run "${DOCS_VERIFY_SCRIPT}"
  pnpm exec puppeteer browsers install chrome
  pnpm run "${DOCS_BUILD_SCRIPT}"
  pnpm run "${DOCS_PRERENDER_SCRIPT}"
  write_release_info
  validate_build_output
  echo "Docs build ready: ${DOCS_DIST}"
}

deploy_docs() {
  [ -n "${CF_DOCS_WORKER_NAME}" ] || fail "Missing Worker name. Set CF_DOCS_WORKER_NAME (preferred), CF_DOCS_PROJECT_NAME, or CF_PAGES_PROJECT_NAME."
  [ -n "${CLOUDFLARE_API_TOKEN:-}" ] || fail "Missing CLOUDFLARE_API_TOKEN."
  [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ] || fail "Missing CLOUDFLARE_ACCOUNT_ID."
  [ -f "${DOCS_WRANGLER_CONFIG}" ] || fail "Wrangler configuration does not exist: ${DOCS_WRANGLER_CONFIG}"

  validate_build_output

  echo "Deploying ${DOCS_DIST} to Worker ${CF_DOCS_WORKER_NAME}"
  pnpm exec wrangler deploy \
    --config "${DOCS_WRANGLER_CONFIG}" \
    --name "${CF_DOCS_WORKER_NAME}"
}

if [ "$#" -gt 1 ]; then
  usage >&2
  exit 2
fi

case "${ACTION}" in
  all | build | deploy) ;;
  *)
    usage >&2
    exit 2
    ;;
esac

ensure_node_version

case "${ACTION}" in
  all)
    build_docs
    deploy_docs
    ;;
  build)
    build_docs
    ;;
  deploy)
    deploy_docs
    ;;
esac
