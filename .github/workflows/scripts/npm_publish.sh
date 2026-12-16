#!/bin/bash
set -euo pipefail

# ---------------------------------------------------------------------
# A script to pack and publish an NPM package via OSS Exit Gate, only
# if its current version does not already exist on the NPM registry.
#
# Usage:
#   npm_publish.sh pack
#   npm_publish.sh publish <tarball> <package_name> <package_version>
#   npm_publish.sh
# ---------------------------------------------------------------------

EXIT_GATE_REGISTRY="https://us-npm.pkg.dev/oss-exit-gate-prod/firebase-extensions--npm/"
EXIT_GATE_REGISTRY_HOST="//us-npm.pkg.dev/oss-exit-gate-prod/firebase-extensions--npm/"
EXIT_GATE_MANIFEST_BUCKET="gs://oss-exit-gate-prod-projects-bucket/firebase-extensions/npm/manifests"

TMP_NPMRC=""
MANIFEST_FILE=""
CLEANUP_TARBALL=""
PACKED_TARBALL=""
PACKED_PACKAGE_NAME=""
PACKED_PACKAGE_VERSION=""

cleanup() {
  [ -n "${TMP_NPMRC}" ] && rm -f "${TMP_NPMRC}"
  [ -n "${MANIFEST_FILE}" ] && rm -f "${MANIFEST_FILE}"
  [ -n "${CLEANUP_TARBALL}" ] && rm -f "${CLEANUP_TARBALL}"
  return 0
}
trap cleanup EXIT

# -------------------
#      Functions
# -------------------

# Returns 0/1 if a NPM package & version already exists on the npm registry.
#   ARGS:
#     1: NPM package name
#     2: NPM package version
npm_package_version_exists() {
  local response
  # e.g. https://registry.npmjs.org/@firebaseextensions/fs-bq-import-collection/0.1.10
  local npm_registry_url="https://registry.npmjs.org/$1/$2"

  response=$(curl --request GET \
    --url "$npm_registry_url" \
    --header 'Content-Type: application/json' \
    -s)

  if [[ $response == *"version not found: $2"* ]]; then
    return 1
  fi

  # Checks the version field exists and matches current version from the returned json response.
  if [[ $response == *"\"version\":\"$2\""* ]]; then
    return 0
  fi

  echo "Error whilst parsing NPM registry response for package $1 and version $2 at url $npm_registry_url" >&2
  exit 1
}

write_github_output() {
  local key="$1"
  local value="$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then
    printf '%s=%s\n' "${key}" "${value}" >> "${GITHUB_OUTPUT}"
  fi
}

pack_package() {
  pwd

  # Confirm the current directory is actually an NPM package with a package.json file.
  if ! [ -f "./package.json" ]; then
    echo "A package.json file could not be found in the current working directory." >&2
    exit 1
  fi

  local pkg_name
  local pkg_version
  pkg_name="$(node -p "require('./package.json').name")"
  pkg_version="$(node -p "require('./package.json').version")"

  # Ensure the package version isn't already published.
  if npm_package_version_exists "${pkg_name}" "${pkg_version}"; then
    echo "NPM package ${pkg_name} and version ${pkg_version} already EXISTS on the NPM registry."
    echo "Skipping publishing of this NPM package."
    write_github_output "should_publish" "false"
    return 0
  fi

  echo "Packing ${pkg_name} version ${pkg_version}..."
  npm --version
  node --version

  local pack_dir="${RUNNER_TEMP:-/tmp}/npm-pack"
  rm -rf "${pack_dir}"
  mkdir -p "${pack_dir}"

  npm pack --pack-destination "${pack_dir}" >/dev/null

  local tarballs=()
  shopt -s nullglob
  tarballs=("${pack_dir}"/*.tgz)
  shopt -u nullglob

  if [ "${#tarballs[@]}" -ne 1 ]; then
    echo "Expected exactly 1 packed tarball in ${pack_dir}, found ${#tarballs[@]}." >&2
    exit 1
  fi

  local tarball="${tarballs[0]}"
  local tar_entries
  tar_entries="$(tar -tzf "${tarball}")"
  if printf '%s\n' "${tar_entries}" | grep -Eq '(^|/)(gha-creds-[^/]*\.json|\.npmrc|manifest\.json)$'; then
    echo "Refusing to publish tarball containing credentials or manifest metadata: ${tarball}" >&2
    printf '%s\n' "${tar_entries}" >&2
    exit 1
  fi

  echo "Packed clean tarball: ${tarball}"
  PACKED_TARBALL="${tarball}"
  PACKED_PACKAGE_NAME="${pkg_name}"
  PACKED_PACKAGE_VERSION="${pkg_version}"

  write_github_output "should_publish" "true"
  write_github_output "tarball" "${tarball}"
  write_github_output "package_name" "${pkg_name}"
  write_github_output "package_version" "${pkg_version}"
}

publish_package() {
  local tarball="${1:-}"
  local pkg_name="${2:-}"
  local pkg_version="${3:-}"

  if [ -z "${tarball}" ] || [ -z "${pkg_name}" ] || [ -z "${pkg_version}" ]; then
    echo "Usage: $0 publish <tarball> <package_name> <package_version>" >&2
    exit 1
  fi

  if [ ! -f "${tarball}" ]; then
    echo "Packed tarball not found: ${tarball}" >&2
    exit 1
  fi

  tarball="$(cd "$(dirname "${tarball}")" && pwd)/$(basename "${tarball}")"
  CLEANUP_TARBALL="${tarball}"

  local pkg_scope=""
  local pkg_short_name="${pkg_name}"
  if [[ "${pkg_name}" == @*/* ]]; then
    pkg_scope="${pkg_name%%/*}"
    pkg_short_name="${pkg_name#*/}"
  fi

  echo "Publishing ${pkg_name} version ${pkg_version} via OSS Exit Gate..."
  npm --version
  node --version

  local access_token
  access_token="$(gcloud auth print-access-token)"
  if [ -z "${access_token}" ]; then
    echo "Failed to obtain Artifact Registry access token from gcloud." >&2
    exit 1
  fi
  if [ -n "${GITHUB_ACTIONS:-}" ]; then
    echo "::add-mask::${access_token}"
  fi
  export EXIT_GATE_AR_TOKEN="${access_token}"

  local tmp_dir="${RUNNER_TEMP:-/tmp}"
  umask 077
  TMP_NPMRC="$(mktemp "${tmp_dir}/exit-gate-npmrc.XXXXXX")"
  MANIFEST_FILE="$(mktemp "${tmp_dir}/exit-gate-manifest.XXXXXX.json")"

  {
    if [ -n "${pkg_scope}" ]; then
      printf '%s:registry=%s\n' "${pkg_scope}" "${EXIT_GATE_REGISTRY}"
    fi
    printf 'registry=%s\n' "${EXIT_GATE_REGISTRY}"
    printf '%s:always-auth=true\n' "${EXIT_GATE_REGISTRY_HOST}"
    printf '%s:_authToken=${EXIT_GATE_AR_TOKEN}\n' "${EXIT_GATE_REGISTRY_HOST}"
  } > "${TMP_NPMRC}"

  (
    cd "${tmp_dir}"
    NPM_CONFIG_USERCONFIG="${TMP_NPMRC}" npm publish "${tarball}" \
      --registry="${EXIT_GATE_REGISTRY}" \
      --access=public \
      --ignore-scripts
  )

  MANIFEST_PKG_NAME="${pkg_name}" MANIFEST_PKG_VERSION="${pkg_version}" node -e '
    const fullName = process.env.MANIFEST_PKG_NAME;
    const version = process.env.MANIFEST_PKG_VERSION;
    const idx = fullName.indexOf("/");
    const group =
      fullName.startsWith("@") && idx !== -1
        ? {
            namespace: fullName.slice(0, idx),
            packages: [{ name: fullName.slice(idx + 1), version }],
          }
        : { packages: [{ name: fullName, version }] };
    const manifest = {
      publish_all: false,
      publishing_groups: [group],
    };
    process.stdout.write(JSON.stringify(manifest, null, 2) + "\n");
  ' > "${MANIFEST_FILE}"

  local manifest_suffix="${GITHUB_RUN_ID:-$(date +%s)}${GITHUB_RUN_ATTEMPT:+-${GITHUB_RUN_ATTEMPT}}"
  local manifest_uri="${EXIT_GATE_MANIFEST_BUCKET}/manifest-${pkg_short_name}-${pkg_version}-${manifest_suffix}.json"
  gcloud storage cp --if-generation-match=0 "${MANIFEST_FILE}" "${manifest_uri}"
}

# -------------------
#    Main Script
# -------------------
MODE="${1:-all}"
case "${MODE}" in
  pack)
    pack_package
    ;;
  publish)
    shift
    publish_package "$@"
    ;;
  all)
    pack_package
    if [ -n "${PACKED_TARBALL}" ]; then
      publish_package "${PACKED_TARBALL}" "${PACKED_PACKAGE_NAME}" "${PACKED_PACKAGE_VERSION}"
    fi
    ;;
  *)
    echo "Unknown mode: ${MODE}" >&2
    echo "Usage: $0 [pack | publish <tarball> <package_name> <package_version>]" >&2
    exit 1
    ;;
esac
