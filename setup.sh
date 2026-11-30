#!/usr/bin/env bash
#
# setup.sh -- put this site into your own Netlify account, from a fresh clone.
#
# What it does, in order:
#   1. finds NETLIFY_PAT in the environment or in .env, and prompts for it if
#      there is a terminal, saving it to .env (mode 600) for next time
#   2. checks that token against Netlify and prints the account it belongs to
#   3. installs the dependencies the Functions bundle needs
#   4. creates a site in that account, or reuses NETLIFY_SITE_ID from .env;
#      newer teams put every new site behind a login, so a site this script
#      creates is opened up (an existing site is never touched), and asks
#      Netlify to drop the "Powered by Netlify" badge (Free plans refuse,
#      which is only a warning)
#   5. deploys public/ and netlify/functions/ to production
#   6. verifies /data.json, /flashcards and the 401 on /teacher
#
# The deployed site keeps its data in Netlify Blobs, which is provisioned with
# the site; the first read seeds it from public/data.json, so there is nothing
# else to set up. The teacher page signs in with the same token.
#
# Usage:
#   ./setup.sh                        # prompt for the token, then deploy
#   ./setup.sh --check                # token and repo checks only, no deploy
#   ./setup.sh --site-name my-quizzes # choose the Netlify subdomain
#   ./setup.sh --new-site             # create a second site, ignore .env
#                                     # (the old id is kept as
#                                     # NETLIFY_SITE_ID_PREVIOUS in .env)
#   ./setup.sh --yes                  # no confirmation prompt (for CI)
#
# A production deploy costs 15 of the Free plan's 300 monthly credits.

set -euo pipefail
umask 077

API="https://api.netlify.com/api/v1"
ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
# npm, the Netlify CLI and netlify.toml are all resolved from the repo root, so
# the script behaves the same however it is invoked.
cd -- "$ROOT"
ENV_FILE="$ROOT/.env"

SITE_NAME=""
ASSUME_YES=0
CHECK_ONLY=0
FORCE_NEW_SITE=0
CREATED_SITE=0
TMP=""

cleanup() { if [ -n "$TMP" ]; then rm -rf "$TMP"; fi; }
trap cleanup EXIT

say()  { printf '%s\n' "$*"; }
step() { printf '\n==> %s\n' "$*"; }
warn() { printf 'warning: %s\n' "$*" >&2; }
die()  { printf 'error: %s\n' "$*" >&2; exit 1; }

# The header comment, from line 2 down to the first line that is not a comment.
usage() { awk 'NR > 1 && /^#/ { line = $0; sub(/^# ?/, "", line); if (line == "" && !seen) next; seen = 1; print line; next } NR > 1 { exit }' "${BASH_SOURCE[0]}"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --site-name)   SITE_NAME="${2:-}"; [ -n "$SITE_NAME" ] || die "--site-name needs a value"; shift 2 ;;
    --site-name=*) SITE_NAME="${1#*=}"; shift ;;
    -y|--yes)      ASSUME_YES=1; shift ;;
    --check)       CHECK_ONLY=1; shift ;;
    --new-site)    FORCE_NEW_SITE=1; shift ;;
    -h|--help)     usage; exit 0 ;;
    *)             die "unknown argument: $1 (try --help)" ;;
  esac
done

confirm() {
  [ "$ASSUME_YES" = 1 ] && return 0
  [ -t 0 ] || die "not a terminal, so nothing to confirm with; re-run with --yes"
  printf '%s [y/N] ' "$1"
  read -r answer || true
  case "$answer" in y|Y|yes|YES) return 0 ;; *) return 1 ;; esac
}

# --- .env helpers -------------------------------------------------------------
# Read and write single keys instead of sourcing the file, so a stray line in it
# can never run as a command.

env_get() {
  [ -f "$ENV_FILE" ] || return 0
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | sed 's/^"//; s/"$//'
}

env_set() {
  local key="$1" value="$2" escaped new
  touch "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  if grep -q "^$key=" "$ENV_FILE"; then
    escaped=$(printf '%s' "$value" | sed 's/[\\/&|]/\\&/g')
    new=$(mktemp)
    sed "s|^$key=.*|$key=$escaped|" "$ENV_FILE" > "$new"
    mv "$new" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
  chmod 600 "$ENV_FILE"
}

json_field() { # file key
  node -e 'const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));const v=j[process.argv[2]];process.stdout.write(v==null?"":String(v))' "$1" "$2"
}

# --- 1. is this the repository we expect? ------------------------------------

step "Checking the working copy"
for f in public/index.html public/data.json netlify.toml netlify/functions/data.mjs package.json; do
  [ -f "$ROOT/$f" ] || die "missing $f -- run this script from a clone of the repository"
done
say "  files present"

command -v curl >/dev/null 2>&1 || die "curl is required"
command -v node >/dev/null 2>&1 || die "node is required (18 or newer)"
command -v npm  >/dev/null 2>&1 || die "npm is required"
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' \
  || die "node 18 or newer is required (found $(node -v))"
say "  node $(node -v)"

TMP=$(mktemp -d)
USER_JSON="$TMP/user.json"
SITE_JSON="$TMP/site.json"
DATA_JSON="$TMP/data.json"
BADGE_JSON="$TMP/badge.json"

# --- 2. the token -------------------------------------------------------------

step "Netlify personal access token"
PAT=""
PAT_SOURCE=""
if [ -n "${NETLIFY_PAT:-}" ]; then
  PAT=$(printf '%s' "$NETLIFY_PAT" | tr -d '[:space:]')
  [ -n "$PAT" ] && PAT_SOURCE="the environment"
fi
if [ -z "$PAT" ]; then
  PAT=$(env_get NETLIFY_PAT | tr -d '[:space:]')
  [ -n "$PAT" ] && PAT_SOURCE=".env"
fi

if [ -z "$PAT" ]; then
  say "  No NETLIFY_PAT in the environment or in .env."
  say "  Create one at https://app.netlify.com/user/applications#personal-access-tokens"
  say "  (User settings -> Applications -> New access token)."
  if [ -t 0 ]; then
    printf '  Paste the token (input hidden): '
    read -rs PAT || true
    printf '\n'
    PAT=$(printf '%s' "$PAT" | tr -d '[:space:]')
  fi
  [ -n "$PAT" ] && PAT_SOURCE="prompt"
fi

[ -n "$PAT" ] || die "a Netlify token is required; set NETLIFY_PAT or add it to .env"

case "$PAT_SOURCE" in
  .env)  say "  using the token in .env" ;;
  prompt) say "  token read from the prompt" ;;
  *)     say "  using NETLIFY_PAT from the environment" ;;
esac

code=$(curl -sS -o "$USER_JSON" -w '%{http_code}' \
  -H "Authorization: Bearer $PAT" -H 'accept: application/json' "$API/user" || true)
[ "$code" = "200" ] || die "Netlify rejected the token (HTTP $code). Create a new one and run this again."
say "  valid for $(json_field "$USER_JSON" email)"

if [ "$CHECK_ONLY" = 1 ]; then
  say ""
  say "Check only: token is good and this is the right repository."
  say "Nothing was written; run ./setup.sh without --check to create the site and deploy."
  exit 0
fi

# Only persist the token once a deploy is actually going ahead, so --check has
# no side effects.
if [ "$PAT_SOURCE" != ".env" ]; then
  env_set NETLIFY_PAT "$PAT"
  say "  saved the token to .env (mode 600, excluded from git)"
fi

# --- 3. dependencies the Functions bundle needs ------------------------------

step "Installing dependencies"
if [ -f "$ROOT/package-lock.json" ]; then
  npm ci --silent || die "installing dependencies failed"
else
  npm install --silent || die "installing dependencies failed"
fi
say "  node_modules ready"

# --- 4. the site -------------------------------------------------------------

step "Netlify site"
SITE_ID=""
[ "$FORCE_NEW_SITE" = 1 ] || SITE_ID="${NETLIFY_SITE_ID:-$(env_get NETLIFY_SITE_ID)}"

if [ -n "$SITE_ID" ]; then
  code=$(curl -sS -o "$SITE_JSON" -w '%{http_code}' \
    -H "Authorization: Bearer $PAT" -H 'accept: application/json' "$API/sites/$SITE_ID" || true)
  if [ "$code" = "200" ]; then
    say "  reusing $(json_field "$SITE_JSON" name) from .env"
  else
    warn "NETLIFY_SITE_ID=$SITE_ID is not reachable with this token (HTTP $code)"
    die "remove it from .env, or pass --new-site to create a fresh site"
  fi
fi

if [ -z "$SITE_ID" ]; then
  ACCOUNT_SLUG="${NETLIFY_ACCOUNT_SLUG:-$(env_get NETLIFY_ACCOUNT_SLUG)}"

  if [ -z "$SITE_NAME" ]; then
    SITE_NAME="phil-2300-quiz"
    say "  no --site-name given, trying \"$SITE_NAME\""
  fi

  create_site() { # name -> writes $SITE_JSON, echoes the HTTP status
    local name="$1" body
    body=$(node -e 'const [n,a]=process.argv.slice(1);process.stdout.write(JSON.stringify(a?{name:n,account_slug:a}:{name:n}))' "$name" "$ACCOUNT_SLUG")
    curl -sS -o "$SITE_JSON" -w '%{http_code}' -X POST \
      -H "Authorization: Bearer $PAT" -H 'content-type: application/json' \
      --data "$body" "$API/sites" || true
  }

  printf '%s' "$SITE_NAME" | grep -Eq '^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$' \
    || die "site names are lowercase letters, digits and hyphens (2-63 characters): $SITE_NAME"

  code=$(create_site "$SITE_NAME")
  if [ "$code" != "201" ] && [ "$code" != "200" ]; then
    # A taken name is the common failure; one retry with a suffix is enough.
    suffixed="$SITE_NAME-$(od -An -N2 -tu2 /dev/urandom | tr -d ' ' | cut -c1-4)"
    warn "\"$SITE_NAME\" was not available (HTTP $code), trying \"$suffixed\""
    code=$(create_site "$suffixed")
    [ "$code" = "201" ] || [ "$code" = "200" ] \
      || die "could not create a site (HTTP $code): $(cat "$SITE_JSON" 2>/dev/null | head -c 300)"
    SITE_NAME="$suffixed"
  fi

  SITE_ID=$(json_field "$SITE_JSON" id)
  [ -n "$SITE_ID" ] || die "Netlify created nothing: $(head -c 300 "$SITE_JSON" 2>/dev/null)"
  # Keep the previously configured site reachable instead of dropping it.
  previous=$(env_get NETLIFY_SITE_ID)
  if [ -n "$previous" ] && [ "$previous" != "$SITE_ID" ]; then
    env_set NETLIFY_SITE_ID_PREVIOUS "$previous"
    say "  previous site id kept as NETLIFY_SITE_ID_PREVIOUS in .env"
  fi
  env_set NETLIFY_SITE_ID "$SITE_ID"
  CREATED_SITE=1
  say "  created \"$(json_field "$SITE_JSON" name)\" with id $SITE_ID"
fi

SITE_URL=$(json_field "$SITE_JSON" ssl_url)
[ -n "$SITE_URL" ] || SITE_URL=$(json_field "$SITE_JSON" url)

# Netlify's newer teams turn on a login gate for every site, and a site created
# on such a team inherits it: all paths, /data.json included, answer 401 with a
# redirect to app.netlify.com. Students cannot read that, so a site this script
# just created is opened up. A site it did not create is left as the owner set
# it -- flipping someone's protection off silently would be worse than stopping.
if [ "$(json_field "$SITE_JSON" sso_login)" = "true" ]; then
  if [ "$CREATED_SITE" != 1 ]; then
    die "$SITE_URL is behind Netlify's login gate; turn it off in Site configuration -> Access & security, or pass --new-site"
  fi
  code=$(curl -sS -X PATCH -o "$SITE_JSON" -w '%{http_code}' \
    -H "Authorization: Bearer $PAT" -H 'content-type: application/json' \
    --data '{"sso_login":false}' "$API/sites/$SITE_ID" || true)
  [ "$code" = "200" ] || die "could not turn off the login gate on the new site (HTTP $code)"
  [ "$(json_field "$SITE_JSON" sso_login)" = "false" ] || die "the new site is still behind Netlify's login gate"
  say "  opened it up (this team puts new sites behind a login by default)"
fi

if [ "$(json_field "$SITE_JSON" has_password)" = "true" ]; then
  warn "this site has a visitor password set; students will be asked for it"
fi

# --- 4b. the "Powered by Netlify" badge --------------------------------------
# Netlify turns this on for projects created on a Free plan, and the switch is
# per project. It is only cosmetic, so a plan that locks it (Free returns 422)
# must not stop the rest of the setup.

step "Powered by Netlify badge"
if [ "$(json_field "$SITE_JSON" built_with_badge_enabled)" = "false" ]; then
  say "  already off"
else
  code=$(curl -sS -X PATCH -o "$BADGE_JSON" -w '%{http_code}' \
    -H "Authorization: Bearer $PAT" -H 'content-type: application/json' \
    --data '{"built_with_badge_enabled":false}' "$API/sites/$SITE_ID" || true)
  if [ "$code" = "200" ] && [ "$(json_field "$BADGE_JSON" built_with_badge_enabled)" = "false" ]; then
    say "  turned off"
  else
    reason=$(json_field "$BADGE_JSON" message)
    warn "could not turn the badge off (HTTP $code${reason:+: $reason})"
    warn "  it is locked on Free plans; remove it under Project configuration -> General on a paid plan"
  fi
fi

# --- 5. deploy ---------------------------------------------------------------

step "Deploying"
say "  publish:   public/"
say "  functions: netlify/functions/"
say "  site:      $SITE_URL"
say ""
say "  One production deploy uses 15 of the Free plan's 300 monthly credits."
confirm "Deploy to production now?" || die "stopped before deploying; nothing was changed"

# Pinned to the CLI release that produced the current deploys. A floating tag
# moves under us, and a future deploy-command change would break this script
# without any change on our side.
NETLIFY_CLI_VERSION="27.22.0"
NETLIFY_SITE_ID="$SITE_ID" NETLIFY_AUTH_TOKEN="$PAT" \
  npx -y "netlify-cli@$NETLIFY_CLI_VERSION" deploy --prod --dir "$ROOT/public" --skip-functions-cache \
    --message "setup.sh: initial deploy" || die "the deploy failed; nothing is live"

# --- 6. verify ---------------------------------------------------------------

step "Verifying $SITE_URL"
code=""
i=0
while [ "$i" -lt 30 ]; do
  code=$(curl -sS -o "$DATA_JSON" -w '%{http_code}' "$SITE_URL/data.json" || true)
  [ "$code" = "200" ] && break
  i=$((i + 1))
  sleep 2
done
[ "$code" = "200" ] || die "/data.json never returned 200 (last HTTP $code)"
say "  /data.json           200  $(node -e 'const d=require(process.argv[1]);const q=d.quizzes||[];console.log(q.length+" quizzes, "+q.reduce((n,x)=>n+(x.questions||[]).length,0)+" questions")' "$DATA_JSON")"

wait_for_status() { # url want
  local url="$1" want="$2" got="" i=0
  while [ "$i" -lt 30 ]; do
    got=$(curl -sS -o /dev/null -w '%{http_code}' "$url" || true)
    [ "$got" = "$want" ] && return 0
    i=$((i + 1))
    sleep 2
  done
  return 1
}

wait_for_status "$SITE_URL/" 200 || die "the page itself never returned 200"
say "  /                    200"

wait_for_status "$SITE_URL/flashcards" 200 || die "/flashcards never returned 200"
say "  /flashcards          200"

wait_for_status "$SITE_URL/teacher" 401 || die "/teacher should answer 401 without a session"
say "  /teacher             401  (sign-in page, as intended)"

say ""
say "Done."
say "  Students:  $SITE_URL"
say "  Flashcards: $SITE_URL/flashcards"
say "  Teacher:   $SITE_URL/teacher"
say ""
say "The teacher page signs in with the same Netlify token. Keep it private:"
say "anyone holding it can publish, and it also administers your account."
say "Published data lives in Netlify Blobs; public/data.json is only the seed."
say ""
say "To deploy later changes, run this script again, or:"
say "  NETLIFY_SITE_ID=$SITE_ID NETLIFY_AUTH_TOKEN=\"\$(sed -n 's/^NETLIFY_PAT=//p' .env)\" \\"
say "    npx netlify-cli@$NETLIFY_CLI_VERSION deploy --prod --dir public"
