#!/bin/bash
# Cut a release: bump the version, commit it unsigned, tag it, and optionally
# push the branch/tag and build+push the container image.
set -euo pipefail

LEVEL="patch"
DO_PUSH=false
DO_TAG=true
DO_DEPLOY=false
USERNAME=""
DEPLOY_ARGS=()

usage() {
  cat <<EOF
Usage: $0 [patch|minor|major] [options] [-- <deploy args>]

Bumps package.json, commits only that file (unsigned), and tags vX.Y.Z.

Options:
  --push               Push the branch and the tag to origin
  --no-tag             Skip creating the vX.Y.Z tag
  --deploy             Build and push the image (needs -U)
  -U, --user=USERNAME  Registry user for --deploy (e.g. yohlime)
  -h, --help           Show this help message and exit

Everything after -- is passed to scripts/deploy-container.sh, e.g.
  $0 patch --push --deploy -U yohlime -- --arch=amd64 --suffix=dev
EOF
  exit "${1:-1}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
  patch | minor | major)
    LEVEL="$1"
    shift
    ;;
  --push)
    DO_PUSH=true
    shift
    ;;
  --no-tag)
    DO_TAG=false
    shift
    ;;
  --deploy)
    DO_DEPLOY=true
    shift
    ;;
  -U | --user)
    [[ $# -ge 2 ]] || {
      echo "Error: $1 requires a value." >&2
      exit 1
    }
    USERNAME="$2"
    shift 2
    ;;
  --user=*)
    USERNAME="${1#*=}"
    shift
    ;;
  --)
    shift
    DEPLOY_ARGS=("$@")
    break
    ;;
  -h | --help) usage 0 ;;
  *)
    echo "Unknown argument: $1" >&2
    usage
    ;;
  esac
done

cd "$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || {
  echo "Error: not inside a git checkout." >&2
  exit 1
}

BRANCH="$(git branch --show-current)"
[[ -n "$BRANCH" ]] || {
  echo "Error: detached HEAD; check out a branch first." >&2
  exit 1
}

# Only package.json is committed, so other local edits are fine, but a
# pre-existing package.json change would be folded into the bump.
if ! git diff --quiet -- package.json || ! git diff --cached --quiet -- package.json; then
  echo "Error: package.json has uncommitted changes; commit or stash them first." >&2
  exit 1
fi

if $DO_DEPLOY && [[ -z "$USERNAME" ]]; then
  echo "Error: --deploy requires -U <registry-user>." >&2
  exit 1
fi

./scripts/bump-version.sh "$LEVEL" --commit
NEW_VER="$(jq -r '.version' package.json)"

if $DO_TAG; then
  git tag "v${NEW_VER}"
  echo "tagged v${NEW_VER}"
fi

if $DO_PUSH; then
  git push origin "$BRANCH"
  if $DO_TAG; then
    git push origin "v${NEW_VER}"
  fi
fi

if $DO_DEPLOY; then
  ./scripts/deploy-container.sh -U "$USERNAME" --push "${DEPLOY_ARGS[@]}"
fi

echo "released v${NEW_VER} on ${BRANCH}"
